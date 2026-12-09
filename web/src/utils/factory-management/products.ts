import { emptyBuildingRequirement } from 'common'
import {
  ByProductItem,
  Factory,
  FactoryItem,
  ItemType,
} from '@/interfaces/planner/FactoryInterface'
import { DataInterface } from '@/interfaces/DataInterface'
import {
  getPartDisplayNameWithoutDataStore,
  getRecipe,
  hasFractionalClock,
} from '@/utils/factory-management/common'
import eventBus from '@/utils/eventBus'
import { addProductBuildingGroup } from '@/utils/factory-management/building-groups/product'
import { fetchGameData } from '@/utils/gameDataService'
import { calculateProductBuildings } from '@/utils/factory-management/buildings'
import { syncBuildingGroups } from '@/utils/factory-management/building-groups/common'
import { getSomersloopIngredientFactor } from '@/utils/factory-management/building-groups/somersloops'
import { formatNumberFully } from '@/utils/numberFormatter'
import { hasNoDemand } from '@/utils/factory-management/status'
import { isAmountSatisfied, isSurplusSignificant } from '@/utils/factory-management/parts'
import { getProductLoop, loopExternalDemand, solveProductLoop } from '@/utils/factory-management/product-loops'

const gameData = await fetchGameData()

export const addProductToFactory = (
  factory: Factory,
  options: {
    id?: string,
    amount?: number,
    recipe?: string,
    requirements?: { [key: string]: { amount: number } },
    displayOrder?: number,
  }
) => {
  // An item with no recipe is not a product. The engine counts its output as supplied while
  // asking for no ingredients and no buildings, so one of these silently satisfies whatever it
  // was added to fix - a shortage clicked from the satisfaction panel simply disappeared.
  // Refused here as well as at the source (getDefaultRecipeIdForPart), because this is the last
  // point before it reaches the plan.
  //
  // An empty row - no item AND no recipe - is the ordinary "add product" button, which hands the
  // user a blank line to fill in. That one is fine.
  if (options.id && !options.recipe) {
    console.warn(`addProductToFactory: Refusing to add "${options.id}" with no recipe!`)
    return
  }

  // If there is no amount set, set it up so that the building count is at least 1.
  if (!options.amount) {
    const recipe = getRecipe(options.recipe, gameData)
    if (!recipe) {
      console.warn('addProductToFactory: Recipe not found!')
      return
    }
    options.amount = recipe.products[0].perMin
  }

  factory.products.push({
    id: options.id ?? '',
    amount: options.amount ?? 1,
    recipe: options.recipe ?? '',
    displayOrder: options.displayOrder ?? factory.products.length,
    requirements: options.requirements ?? {},
    // Zeroed rather than `{}`: a blank row is stored content and goes over the wire
    // like any other, and the schema on the far side wants both fields.
    buildingRequirements: { ...emptyBuildingRequirement },
    byProducts: [],
    buildingGroups: [],
    buildingGroupsTrayOpen: false,
    buildingGroupsHaveProblem: false,
    buildingGroupItemSync: true,
    completed: false,
  })

  // Since we now depend upon the factory having its building requirements calculated for the building groups to be added correctly, do that now.
  calculateProductBuildings(factory, gameData)

  // Also push the first product building group, telling it to match the building count of the product.
  addProductBuildingGroup(
    factory.products[factory.products.length - 1],
    factory,
    true
  )
}

type Recipe = NonNullable<ReturnType<typeof getRecipe>>

// The DOM id of one product row, shared by the row itself, by the byproduct markers it carries
// and by everything that jumps to it — an import's View button lands on the product supplying it
// rather than on the supplying factory's card, which only says "somewhere in here".
//
// `subject` is the product's part, a byproduct's part, or a power producer's building: a producer's
// own id is a random instance number, so its row is addressed by what it burns.
export const productRowId = (factoryId: number | string, subject: string): string =>
  `${factoryId}-products-item-${subject}`

export const productHasFractionalClock = (product: FactoryItem): boolean =>
  hasFractionalClock(product.buildingGroups)

// Loops through all products and figures out what they produce and what they require, then adds it to the factory.parts object.
export const calculateProducts = (factory: Factory, gameData: DataInterface) => {
  factory.products.forEach(product => {
    product.requirements = {} // Prevents orphaning

    const recipe = getRecipe(product.recipe, gameData)
    if (!recipe) {
      console.warn(`calculateProductRequirements: Recipe with ID ${product.recipe} not found. It could be the user has not yet selected one.`)
      return
    }

    // Whole-number-driven quantities that land a rounding-hair off an integer (e.g. a
    // typed ingredient of 1234 reverse-solving to 822.667 and recomputing as 1234.001)
    // snap to the integer the user meant. When any building group carries a fractional
    // overclock (223.333%), that precision is deliberate — derived values are treated as
    // accurate and never snapped, keeping the planner aligned with in-game figures.
    const snapProductValues = !productHasFractionalClock(product)

    // The game does not go more precise than 3 decimal places, so quantities must not either.
    product.amount = formatNumberFully(product.amount, 3, snapProductValues)

    if (!product.amount || product.amount < 0) {
      // If the product amount is negative, this causes issues with calculations, so force it to 0.
      product.amount = 1
      console.warn('products: calculateProducts: Product amount is <= 0, force setting to 1 to prevent calculation errors.')
      eventBus.emit('toast', {
        message: 'You cannot set a product quantity to be <=0. Setting to 1 to prevent calculation errors. <br>If you need to enter 0.x of numbers, enter a period then the number e.g. ".5".',
        type: 'warning',
      })
    }

    // Somersloops boost output without extra ingredient cost, so amount-derived
    // ingredient demand is discounted by the groups' physical/output effective ratio.
    const sloopIngredientFactor = getSomersloopIngredientFactor(product.buildingGroups, product.buildingRequirements?.name ?? '')

    // Calculate the ingredients needed to make this product.
    recipe.ingredients.forEach(ingredient => {
      if (isNaN(ingredient.amount)) {
        console.error(`Invalid ingredient amount for ingredient "${ingredient.part}". Skipping.`)
        return
      }

      // === Now we need to calculate the parts required per min to make the product ===
      const productIngredientRatio = product.amount / recipe.products[0].perMin // This formula should have no rounding - the decimal points are important here for the floating point calculations
      let ingredientRequired = ingredient.perMin * productIngredientRatio * sloopIngredientFactor
      // 3dp round + (context-dependent) near-integer snap: a 3dp-capped product amount
      // reverse-solved from a whole-number ingredient (1234 oil -> 822.667 plastic)
      // recomputes here as 1234.0005, which used to display as the baffling 1234.001.
      ingredientRequired = formatNumberFully(ingredientRequired, 3, snapProductValues)

      // Handle the ingredients
      // Set the amount that the individual products need for display purposes.
      if (!product.requirements[ingredient.part]) {
        product.requirements[ingredient.part] = {
          amount: 0,
        }
      }

      product.requirements[ingredient.part].amount += ingredientRequired
    })
  })

  // Now calculate byproducts
  calculateByProducts(factory, gameData)
}

export const calculateByProducts = (factory: Factory, gameData: DataInterface): void => {
  factory.byProducts = [] // Prevents orphaning / duplication
  factory.products.forEach(product => {
    product.byProducts = [] // Prevents orphaning / duplication

    const recipe = getRecipe(product.recipe, gameData)

    if (!recipe) {
      console.warn('getByProduct: Could not get recipe, user may not have picked one yet.')
      return
    }

    const byProducts = recipe.products.filter(p => p.isByProduct)

    if (byProducts.length === 0) {
      return
    }

    byProducts.forEach(byProduct => {
      // We need to get ratio of product to byProduct by looking at the recipe's original product amount and the byProduct amount.
      const byProductRatio = byProduct.amount / recipe.products[0].amount

      // Now we compare the product.amount (the amount being produced) and times by the ratio to get the byProduct amount.
      const byProductAmount = formatNumberFully(product.amount * byProductRatio, 3, !productHasFractionalClock(product))

      if (!product.byProducts) {
        product.byProducts = []
      }

      // Add to the byProducts of the product
      product.byProducts.push({
        id: byProduct.part,
        byProductOf: product.id,
        amount: byProductAmount,
      })

      // Now we need to add the byProduct to the factory's byProducts array for use by the Exports array purposes
      const byProductExists = factory.byProducts.find(p => p.id === byProduct.part)

      if (!byProductExists) {
        factory.byProducts.push({
          id: byProduct.part,
          amount: byProductAmount,
          byProductOf: product.id,
        })
      } else {
        byProductExists.amount += byProductAmount
      }
    })
  })
}

export const shouldShowFix = (product: FactoryItem, factory: Factory): string | null => {
  // Calculate whether the product should be trimmed or not by checking:
  // 1. Part requirements of the item are more than internal demand
  // 2. Exported difference is more than 0

  if (!product?.id) {
    return null
  }

  const part = factory.parts[product.id]

  if (!part) {
    console.error(`Part not found for product ID ${product.id}!`)
    return null
  }

  // It's likely a new product or empty one, no need to show trim
  if (product.amount === 0 || product.amount === 1) {
    return null
  }

  // It's in demand but not enough is being produced. Judged with the engine's own tolerance, so
  // a float-rounding hair (-0.00000000000003) does not offer a Satisfy the part has no need of.
  if (!isAmountSatisfied(part.amountRemaining, part.amountRequired)) {
    return 'deficit'
  }

  // If the part does not have a demand, we should show nothing as it could be an end product
  if (part.amountRequired === 0) {
    return null
  }

  if (!isSurplusSignificant(part.amountRemaining, part.amountRequired)) {
    return null
  }

  // In a ring (Recycled Plastic and Recycled Rubber feeding each other) every line is "in demand",
  // because the other line eats it. What the ring makes on top of that is its output, the same as
  // an end product's, unless something outside the ring asks for less than it makes. Trimming it
  // otherwise would walk the whole ring down to nothing.
  const loop = getProductLoop(factory, product)
  if (loop.length > 0 && !isSurplusSignificant(loopExternalDemand(factory, loop, product.id), part.amountRequired)) {
    return null
  }

  if (part.amountRemaining > 0) {
    return 'surplus'
  }

  // Must then mean it's exactly right at remaining 0.
  return null
}

// A Trim offered because imports already cover part of the demand is a different proposition to
// an ordinary one: it does not cut production down to the requirement, it cuts it to whatever the
// imports leave over. The button says so, because the figure is smaller than a plain Trim's and
// would otherwise look like it had cut too far.
export const isImportShortfallTrim = (product: FactoryItem, factory: Factory): boolean => {
  const part = factory.parts[product.id]
  return !!part && part.amountSuppliedViaInput > 0 && part.amountSuppliedViaProduction > 0
}

export const shouldShowInternal = (product: FactoryItem | ByProductItem, factory: Factory) => {
  if (!factory.parts[product.id]) {
    return false
  }
  return factory.parts[product.id].amountRequiredProduction > 0 ||
    factory.parts[product.id].amountRequiredPower > 0 ||
    (factory.parts[product.id].amountRequiredBuildings ?? 0) > 0
}

// Delegates so the product row and the noDemand status can never disagree about what "no demand"
// means. status.ts is a leaf, so importing it here closes no cycle.
export const shouldShowNotInDemand = (product: FactoryItem, factory: Factory) =>
  hasNoDemand(factory, product.id)

// The quantity fixProduct would set, without setting it. The Satisfy and Trim buttons name it, so
// the user can see what they are agreeing to before pressing rather than after.
//
// Null when the question cannot be answered — a half-built product, or one whose part ledger has
// not been calculated yet — in which case the button falls back to naming no figure at all.
export const fixProductTarget = (product: FactoryItem, factory: Factory): number | null => {
  if (!product?.id || !factory.parts[product.id]) {
    return null
  }

  // A line in a ring is solved together with the rest of the ring, or Satisfy on one line only
  // moves the shortage to the next.
  const loopAmounts = solveProductLoop(factory, product)
  if (loopAmounts?.has(product)) {
    return loopAmounts.get(product) as number
  }

  const partData = factory.parts[product.id]

  // What is left to make once every other source is counted. #595: imports are one of them —
  // import 1425 of a part you need 2740 of and only 1315 is left to make. Not amountSupplied,
  // which folds in amountSuppliedViaRaw: for a hand-gathered raw that is the whole shortfall.
  const diff = partData.amountRequired -
    partData.amountSuppliedViaProduction -
    partData.amountSuppliedViaInput

  // + product.amount because this product's own output sits inside amountSuppliedViaProduction,
  // making the result a quantity to set rather than one to add. Floored at zero: with enough
  // imported or dropped as a byproduct the sum goes negative, and zero means stop making it.
  return Math.max(0, diff + product.amount)
}

export const fixProduct = (product: FactoryItem, factory: Factory): void => {
  // If the product is not found, throw
  if (!product.id) {
    const error = 'products: fixPart: Product ID is missing!'
    console.error(error)
    throw new Error(error)
  }
  // If the part is not found, throw
  if (!factory.parts[product.id]) {
    const error = `products: fixPart: Part data for "${product.id}" is missing!`
    console.error(error)
    throw new Error(error)
  }

  // A ring is set as a whole: the same answer fixProductTarget named for this line, plus the
  // other lines it depends on.
  const loopAmounts = solveProductLoop(factory, product)
  if (loopAmounts?.has(product)) {
    loopAmounts.forEach((amount, line) => {
      line.amount = amount
    })
    return
  }

  // Non-null: both throwing guards above have already run.
  product.amount = fixProductTarget(product, factory) as number

  // updateFactory must be called!
}

export const getProduct = (
  factory: Factory,
  productId: string,
  productOnly = false,
  byProductOnly = false
): FactoryItem | ByProductItem | undefined => {
  const product = factory.products.find(product => product.id === productId)
  const byProduct = factory.byProducts.find(product => product.id === productId)

  if (productOnly) {
    return product ?? undefined
  }
  if (byProductOnly) {
    return byProduct ?? undefined
  }
  return product ?? byProduct ?? undefined
}

export const updateProductAmountViaByproduct = (product: FactoryItem, part: string, gameData: DataInterface) => {
  const byProduct = product.byProducts?.find(bp => bp.id === part)

  if (!byProduct) {
    const error = `products: updateProductAmountViaByproduct: No byproduct part ${part} found for product ${product.id}!`
    console.error(error)
    throw new Error(error)
  }

  product.amount = getProductAmountByPart(product, part, 'byproduct', byProduct.amount, gameData)

  if (product.amount <= 0) {
    console.warn('product: setProductQtyByByproduct: product amount is less than 0.1, force setting to 0.1')
    eventBus.emit('toast', {
      message: 'You cannot set a byproduct to be 0. Setting product amount to 0.1 to prevent calculation errors. <br>If you need to enter 0.x of numbers, use your cursor to do so.',
      type: 'warning',
    })
    product.amount = 0.1
  }

  // Must call update factory!
}

export const updateProductAmountViaRequirement = async (product: FactoryItem, part: string) => {
  const ingredient = product.requirements[part]

  if (!ingredient) {
    const error = `products: updateProductAmountByRequirement: No ingredient part ${part} found for product ${product.id}!`
    console.error(error)
    throw new Error(error)
  }

  product.amount = getProductAmountByPart(
    product,
    part,
    'requirement',
    ingredient.amount,
    gameData
  )

  if (product.amount <= 0) {
    console.warn('product: setProductQtyByRequirement: product amount is less than 0, force setting to 0.1')
    eventBus.emit('toast', {
      message: 'You cannot set an ingredient to be 0. Setting product amount to 0.1 to prevent calculation errors. <br>If you need to enter 0.x of numbers, use your cursor to do so.',
      type: 'warning',
    })
    product.amount = 0.1
  }

  // Must call update factory!
}

// This function gets the amount of a product based off the new amount wanted for the part and recipe used.
export const getProductAmountByPart = (
  product: FactoryItem,
  part: string,
  type: 'byproduct' | 'requirement',
  newAmount: number | undefined,
  gameData: DataInterface
) => {
  if (!newAmount || newAmount < 0) {
    return 0
  }
  const recipe = getRecipe(product.recipe, gameData)
  if (!recipe) {
    const error = `products: getProductQtyByAmount: No recipe found for product ${product.id}!`
    console.error(error)
    throw new Error(error)
  }

  let recipeAmount: number

  if (type === 'byproduct') {
    recipeAmount = recipeByproductPerMin(part, recipe)
  } else {
    recipeAmount = recipeIngredientPerMin(part, recipe)
  }

  if (!recipeAmount || recipeAmount <= 0) {
    return 0.1
  }

  return recipe.products[0].perMin * newAmount / recipeAmount
}

export const recipeByproductPerMin = (part: string, recipe: Recipe) => {
  // Seems byproduct is used in power recipes
  const byproduct = [...recipe.products, ...(recipe.byproduct ?? [])].find(bp => bp.part === part)
  if (!byproduct) {
    const error = `products: recipeByproductPerMin: No byproduct found for part ${part} in recipe ${recipe.id}!`
    console.error(error)
    throw new Error(error)
  }
  return byproduct.perMin
}

export const recipeIngredientPerMin = (ingredientPart: string, recipe: Recipe) => {
  const ingredient = recipe.ingredients.find(i => i.part === ingredientPart)
  if (!ingredient) {
    const error = `products: recipeIngredientPerMin: No ingredient found for part ${ingredientPart} in recipe ${recipe.id}!`
    console.error(error)
    throw new Error(error)
  }
  return ingredient.perMin
}

export const isPartByProductOfRecipe = (part: string, recipeId: string, gameData: DataInterface) => {
  const recipe = getRecipe(recipeId, gameData)

  if (!recipe) {
    console.warn(`isPartByProductOfRecipe: Recipe with ID ${recipeId} not found. It could be the user has not yet selected one.`)
    return false
  }

  return recipe.products.some(p => p.part === part && p.isByProduct)
}

// Takes the byproduct and swaps it for the product recipe otherwise the planner does real dumb shit
export const byProductAsProductCheck = (product: FactoryItem, gameData: DataInterface) => {
  // Check if a swap is required
  const required = isPartByProductOfRecipe(product.id, product.recipe, gameData)

  if (!required) {
    return
  }

  // Get what should be the correct product recipe combo. We do this by getting the recipeId and simply replacing the product's productId with that instead and updating the factory.
  const recipe = getRecipe(product.recipe, gameData)
  const oldPartName = getPartDisplayNameWithoutDataStore(product.id, gameData)

  if (!recipe) {
    console.warn(`isPartByProductOfRecipe: Recipe with ID ${product.recipe} not found. It could be the user has not yet selected one.`)
    return false
  }

  const newProductId = recipe.products[0].part

  console.log(`products: swapByProductRecipeForProduct: Replacing byproduct ${product.id} with ${newProductId}`)
  eventBus.emit('toast', {
    message: `The chosen Byproduct <b>${oldPartName}</b> was swapped for the producing Product <b>${recipe.displayName}</b>.<br>Update the Byproduct ingredient on <b>${recipe.displayName}</b> for the desired item quantity.`,
    type: 'info',
    timeout: 10000,
  })
  product.id = recipe.products[0].part
}

export const increaseProductQtyViaBuilding = (
  product: FactoryItem,
  factory: Factory,
  gameData: DataInterface,
  origin: 'buildingGroup' | 'item' = 'item'
) => {
  const newVal = product.buildingRequirements.amount

  if (newVal < 0 || !newVal) {
    product.buildingRequirements.amount = 0 // Prevents the product being totally deleted
    return
  }

  // Get the recipe for the product in order to get the new quantity
  const recipe = getRecipe(product.recipe, gameData)

  if (!recipe) {
    console.error('No recipe found for product!', product)
    throw new Error('No recipe found for product!')
  }

  // Set the new quantity of the product
  product.amount = recipe.products[0].perMin * newVal

  // If item building group sync is enabled, rebalance it now.
  if (product.buildingGroupItemSync && origin !== 'buildingGroup') {
    syncBuildingGroups(product, ItemType.Product, factory, {
      forceRebalance: true,
      origin: 'item',
    })
  }

  // Must call updateFactory!
}
