import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { factorySchema } from 'common'
import { Factory, FactoryItem, ItemType } from '@/interfaces/planner/FactoryInterface'
import { calculateFactories, newFactory } from '@/utils/factory-management/factory'
import {
  addProductToFactory,
  byProductAsProductCheck,
  fixProduct,
  fixProductTarget,
  getProduct,
  getProductAmountByPart,
  increaseProductQtyViaBuilding,
  isPartByProductOfRecipe,
  recipeByproductPerMin,
  recipeIngredientPerMin,
  shouldShowFix,
  shouldShowInternal,
  shouldShowNotInDemand,
  updateProductAmountViaByproduct,
  updateProductAmountViaRequirement,
} from '@/utils/factory-management/products'
import { gameData } from '@/utils/gameData'
import { addInputToFactory } from '@/utils/factory-management/inputs'
import { calculatePartMetrics } from '@/utils/factory-management/parts'
import { create321Scenario } from '@/utils/factory-setups/321-product-byproduct-trimming'
import { create341Scenario } from '@/utils/factory-setups/341-fissible-uranium-issues'
import eventBus from '@/utils/eventBus'
import { getRecipe } from '@/utils/factory-management/common'
import { addBuildingGroup } from '@/utils/factory-management/building-groups/common'

vi.mock('@/utils/eventBus', () => ({
  default: {
    emit: vi.fn(),
    on: vi.fn(),
  },
}))

const mockIngotIron = {
  id: 'IronIngot',
  amount: 123,
  recipe: 'IngotIron',
}
const mockIngotCopper = {
  id: 'CopperIngot',
  amount: 123,
  recipe: 'IngotCopper',
}

describe('products', () => {
  let mockFactory: Factory

  beforeEach(() => {
    mockFactory = newFactory('Iron Ingots')
    addProductToFactory(mockFactory, mockIngotIron)
    calculateFactories([mockFactory], gameData)
  })

  describe('addProductToFactory', () => {
    it('should add a product to a factory', () => {
      expect(mockFactory.products).toHaveLength(1)
      expect(mockFactory.products[0].id).toBe('IronIngot')
    })

    it('should add a product of different recipe to the factory', () => {
      const mockProductAlt = {
        id: 'IronIngot',
        amount: 123,
        recipe: 'Alternate_IngotIron',
      }
      addProductToFactory(mockFactory, mockProductAlt)

      expect(mockFactory.products).toHaveLength(2)
      expect(mockFactory.products[1].id).toBe('IronIngot')
    })

    it('should add a part to the factory', () => {
      expect(mockFactory.parts.IronIngot).toBeDefined()
    })

    // The blank row the "Add Product" button hands the user is stored content and goes
    // over the wire like anything else. Left as `{}` the room's schema refused it, and
    // the client stopped sending that plan anything at all.
    it('should give a blank row a zeroed building requirement, not an empty object', () => {
      const blank = newFactory('Blank')
      // What the "Add Product" button asks for.
      addProductToFactory(blank, { id: '', amount: 1 })

      expect(blank.products[0].id).toBe('')
      expect(blank.products[0].buildingRequirements).toEqual({ name: '', amount: 0 })
      expect(factorySchema.safeParse(blank).success).toBe(true)
    })

    it('should add proper display orders', () => {
      addProductToFactory(mockFactory, mockIngotIron)
      addProductToFactory(mockFactory, mockIngotCopper)

      expect(mockFactory.products[0].displayOrder).toBe(0)
      expect(mockFactory.products[1].displayOrder).toBe(1)
    })

    it('should add a product at a building count of 1', () => {
      addProductToFactory(mockFactory, {
        id: 'IronIngot',
        recipe: 'IngotIron',
      })

      expect(mockFactory.products[1].buildingRequirements.amount).toBe(1)
    })

    describe('building groups', () => {
      beforeEach(() => {
        mockFactory = newFactory('Iron Ingots')
      })

      it('should add a building group to a product, with the expected buildings', () => {
        addProductToFactory(mockFactory, {
          id: 'IronIngot',
          amount: 60, // 2 buildings
          recipe: 'IngotIron',
        })

        const group = mockFactory.products[0].buildingGroups[0]
        expect(group.buildingCount).toBe(2)
      })

      it('should add a building group to a product, with the expected parts', () => {
        addProductToFactory(mockFactory, {
          id: 'IronIngot',
          amount: 60,
          recipe: 'IngotIron',
        })

        const group = mockFactory.products[0].buildingGroups[0]
        expect(group.parts.IronIngot).toBe(60)
        // Ingredients are not known until the factory has been calculated
        expect(group.parts.OreIron).toBeUndefined()
      })
    })
  })

  describe('calculateProducts', () => {
    beforeEach(() => {
      mockFactory.products = []
      mockFactory.parts = {}
    })
    afterEach(() => {
      vi.resetAllMocks()
    })
    it('should calculate the products and produce the correct part info', () => {
      addProductToFactory(mockFactory, mockIngotIron)
      addProductToFactory(mockFactory, mockIngotCopper)
      calculateFactories([mockFactory], gameData)

      // Expect the parts to exist
      expect(mockFactory.parts.IronIngot).toBeDefined()
      expect(mockFactory.parts.CopperIngot).toBeDefined()

      // Expect the parts to have the correct amount of surplus data
      expect(mockFactory.parts.IronIngot.amountSuppliedViaProduction).toBe(123)
      expect(mockFactory.parts.IronIngot.amountSupplied).toBe(123)
      expect(mockFactory.parts.IronIngot.amountRemaining).toBe(123)
      expect(mockFactory.parts.IronIngot.satisfied).toBe(true)
      // Power comes from the building groups: each product needs 4.1 smelters, realised as
      // 5 smelters @ 82% = 5 * 4MW * 0.82^1.321928 = 15.4MW, times two products.
      expect(mockFactory.power.consumed).toBe(30.8)

      // Expect the raw resources to exist
      expect(mockFactory.rawResources.OreIron).toBeDefined()
      expect(mockFactory.rawResources.OreCopper).toBeDefined()
      expect(mockFactory.parts.OreIron).toBeDefined()
      expect(mockFactory.parts.OreCopper).toBeDefined()
      // Expect the raw resources to have the correct amounts
      expect(Number(mockFactory.rawResources.OreIron.amount.toFixed(3))).toBe(123)
      expect(Number(mockFactory.rawResources.OreCopper.amount.toFixed(3))).toBe(123)

      // Expect the rawResource data to be correct
      expect(mockFactory.rawResources.OreIron.name).toBe('Iron Ore')
      expect(mockFactory.parts.OreIron.isRaw).toBe(true)

      // Expect the product to have the correct amount of requirement data
      expect(Number(mockFactory.products[0].requirements.OreIron.amount.toFixed(3))).toBe(123)
    })

    it('should properly calculate part requirements when the recipe returns more than 1 part itself', () => {
      const mockProduct = {
        id: 'CircuitBoard',
        amount: 98,
        recipe: 'Alternate_CircuitBoard_2',
      }

      addProductToFactory(mockFactory, mockProduct)
      calculateFactories([mockFactory], gameData)

      expect(mockFactory.parts.CircuitBoard.amountSupplied).toBe(98)
      expect(mockFactory.parts.HighSpeedWire.amountRequired).toBe(420) // Nice
      expect(mockFactory.parts.Plastic.amountRequired).toBe(140)
    })
    it('should properly calculate part requirements when the recipe returns more than 1 part itself along with rounding', () => {
      const mockProduct = {
        id: 'CircuitBoard',
        amount: 100,
        recipe: 'Alternate_CircuitBoard_2',
      }

      addProductToFactory(mockFactory, mockProduct)
      calculateFactories([mockFactory], gameData)

      expect(mockFactory.parts.CircuitBoard.amountSupplied).toBe(100)
      expect(Number(mockFactory.parts.HighSpeedWire.amountRequired.toFixed(3))).toBe(428.571)
      expect(Number(mockFactory.parts.Plastic.amountRequired.toFixed(3))).toBe(142.857)
    })
    it('should properly calculate metrics when two products require the same ingredient', () => {
      const mockProductIronPlate = {
        id: 'IronPlate',
        amount: 100,
        recipe: 'IronPlate',
      }
      const mockProductIronRod = {
        id: 'IronRod',
        amount: 100,
        recipe: 'IronRod',
      }
      mockIngotIron.amount = 100

      // Reset the mock factory, we want very specific detail here
      mockFactory.products = []
      mockFactory.parts = {}

      // Add the product that's being used
      addProductToFactory(mockFactory, mockIngotIron)

      // Add the products being made
      addProductToFactory(mockFactory, mockProductIronPlate)
      addProductToFactory(mockFactory, mockProductIronRod)

      calculateFactories([mockFactory], gameData)

      // Expect the ingredient requirements to be correct
      // Iron Plate ratio is 3:2 so 150 iron ingots are required
      // Iron Rod ratio is 1:1 so 100 iron ingots are required
      // Totalling 250 Iron Ingots
      expect(mockFactory.parts.IronIngot.amountRequired).toBe(250)

      // Expect the calculation to be correct
      // Producing 100 iron ingots
      expect(mockFactory.parts.IronIngot.amountSupplied).toBe(100)
      // Therefore we expect a deficit of 150 iron ingots
      expect(mockFactory.parts.IronIngot.amountRemaining).toBe(-150)
      // Thus should not be satisfied
      expect(mockFactory.parts.IronIngot.satisfied).toBe(false)
    })

    it('should properly calculate metrics when two same products are using different recipes', () => {
      const mockProduct1 = {
        id: 'IronPlate',
        amount: 100,
        recipe: 'IronPlate',
      }
      const mockProduct2 = {
        id: 'IronPlate',
        amount: 100,
        recipe: 'Alternate_CoatedIronPlate',
      }

      // Add the products that's being used
      addProductToFactory(mockFactory, mockProduct1)
      addProductToFactory(mockFactory, mockProduct2)

      calculateFactories([mockFactory], gameData)

      // This should result in 200 iron plates being made.
      expect(mockFactory.parts.IronPlate.amountSupplied).toBe(200)
      expect(mockFactory.parts.IronPlate.amountSuppliedViaProduction).toBe(200)
      expect(mockFactory.parts.IronPlate.amountRemaining).toBe(200) // Should be 200 left as there's no demand
      expect(mockFactory.parts.IronPlate.amountSuppliedViaInput).toBe(0)
    })
    it('should properly calculate metrics when products are duplicated using same recipe', () => {
      const mockProduct1 = {
        id: 'IronPlate',
        amount: 100,
        recipe: 'IronPlate',
      }
      const mockProduct2 = {
        id: 'IronPlate',
        amount: 200,
        recipe: 'IronPlate',
      }
      // Add the products that's being used
      addProductToFactory(mockFactory, mockProduct1)
      addProductToFactory(mockFactory, mockProduct2)

      calculateFactories([mockFactory], gameData)

      // This should result in 300 iron plates being made.
      expect(mockFactory.parts.IronPlate.amountSupplied).toBe(300)
      expect(mockFactory.parts.IronPlate.amountSuppliedViaProduction).toBe(300)
      expect(mockFactory.parts.IronPlate.amountRemaining).toBe(300) // No demands, 300 left
      expect(mockFactory.parts.IronPlate.amountSuppliedViaInput).toBe(0)
    })
    it('should properly calculate metrics when products are duplicated 3 times using different recipes', () => {
      const mockProduct1 = {
        id: 'IronPlate',
        amount: 50,
        recipe: 'IronPlate',
      }
      const mockProduct2 = {
        id: 'IronPlate',
        amount: 50,
        recipe: 'Alternate_CoatedIronPlate',
      }
      const mockProduct3 = {
        id: 'IronPlate',
        amount: 50,
        recipe: 'Alternate_CoatedIronPlate',
      }
      // Add the products that's being used
      addProductToFactory(mockFactory, mockProduct1)
      addProductToFactory(mockFactory, mockProduct2)
      addProductToFactory(mockFactory, mockProduct3)

      calculateFactories([mockFactory], gameData)

      // This should result in 150 iron plates being made.
      expect(mockFactory.parts.IronPlate.amountSupplied).toBe(150)
      expect(mockFactory.parts.IronPlate.amountSuppliedViaProduction).toBe(150)
      expect(mockFactory.parts.IronPlate.amountRemaining).toBe(150) // No demands, 150 left
      expect(mockFactory.parts.IronPlate.amountSuppliedViaInput).toBe(0)
    })

    it('should properly handle product amounts set to 0', () => {
      const mockProduct = {
        id: 'IronPlate',
        amount: 0,
        recipe: 'IronPlate',
      }

      addProductToFactory(mockFactory, mockProduct)
      calculateFactories([mockFactory], gameData)

      // A 0 amount product is normalised at creation to 1 building's worth of output (20/min for Iron Plate)
      expect(mockFactory.products[0].amount).toBe(20)
      expect(mockFactory.parts.IronPlate.amountSupplied).toBe(20)
      expect(mockFactory.parts.IronPlate.amountRemaining).toBe(20)
      expect(mockFactory.parts.IronIngot.amountRequired).toBe(30)
    })

    it('should round product amounts to 3 decimal places as the game goes no more precise', () => {
      const mockProduct = {
        id: 'IronPlate',
        amount: 1.6666666667,
        recipe: 'IronPlate',
      }

      addProductToFactory(mockFactory, mockProduct)
      calculateFactories([mockFactory], gameData)

      expect(mockFactory.products[0].amount).toBe(1.667)
    })
  })

  describe('calculateByProducts', () => {
    beforeEach(() => {
      mockFactory.name = 'Fuel'
    })
    it('should do nothing if the recipe contains no byproducts', () => {
      const mockProductWithoutByProducts = {
        id: 'IronIngot',
        amount: 100,
        recipe: 'IngotIron',
      }

      addProductToFactory(mockFactory, mockProductWithoutByProducts)
      calculateFactories([mockFactory], gameData)

      expect(mockFactory.products[0].byProducts).toHaveLength(0)
    })
    it('should calculate byproducts', () => {
      mockFactory.products = []
      const mockProductWithByProducts = {
        id: 'LiquidFuel',
        amount: 100,
        recipe: 'LiquidFuel',
      }

      addProductToFactory(mockFactory, mockProductWithByProducts)
      calculateFactories([mockFactory], gameData)

      expect(mockFactory.products[0].id).toBe('LiquidFuel')
      expect(mockFactory.products[0].byProducts).toHaveLength(1)
      // @ts-ignore
      expect(mockFactory.products[0].byProducts[0].id).toBe('PolymerResin')

      // Expect that the ByProduct exists in the factory.byProducts array
      expect(mockFactory.byProducts[0].id).toBe('PolymerResin')

      // Expect that the byproduct has been added to the parts array for potential consumption by other products.
      expect(mockFactory.parts.PolymerResin.amountSupplied).toBe(75)
    })
    it('should round byproduct amounts to 3 decimal places', () => {
      mockFactory.products = []
      const mockProductWithByProducts = {
        id: 'LiquidFuel',
        amount: 1.111, // Byproduct ratio is 0.75, so 0.83325 unrounded
        recipe: 'LiquidFuel',
      }

      addProductToFactory(mockFactory, mockProductWithByProducts)
      calculateFactories([mockFactory], gameData)

      // @ts-ignore
      expect(mockFactory.products[0].byProducts[0].amount).toBe(0.833)
    })
  })

  describe('shouldShowInternal', () => {
    it('should return false if part could not be found', () => {
      mockFactory.parts = {}
      expect(shouldShowInternal(mockFactory.products[0], mockFactory)).toBe(false)
    })
    it('should show when the product is used internally', () => {
      addProductToFactory(mockFactory, {
        id: 'IronIngot',
        amount: 100,
        recipe: 'IngotIron',
      })
      addProductToFactory(mockFactory, {
        id: 'IronPlate',
        amount: 100,
        recipe: 'IronPlate',
      })
      calculateFactories([mockFactory], gameData)

      expect(shouldShowInternal(mockFactory.products[0], mockFactory)).toBe(true)
    })

    it('should not show when product is not used internally', () => {
      addProductToFactory(mockFactory, {
        id: 'IronIngot',
        amount: 100,
        recipe: 'IngotIron',
      })
      calculateFactories([mockFactory], gameData)

      expect(shouldShowInternal(mockFactory.products[0], mockFactory)).toBe(false)
    })
  })

  describe('shouldShowFix', () => {
    it('should return null if there\'s no product', () => {
      expect(shouldShowFix({} as FactoryItem, mockFactory)).toBeNull()
    })
    it('should return null if there\'s no part', () => {
      mockFactory.parts = {}
      expect(shouldShowFix(mockFactory.products[0], mockFactory)).toBeNull()
    })
    it('should return null if there\'s no product amount', () => {
      mockFactory.products[0].amount = 0
      expect(shouldShowFix(mockFactory.products[0], mockFactory)).toBeNull()

      mockFactory.products[0].amount = 1
      expect(shouldShowFix(mockFactory.products[0], mockFactory)).toBeNull()
    })
    it('should return deficit if there\'s an deficit', () => {
      calculatePartMetrics(mockFactory, gameData)
      // Create a deficit
      mockFactory.parts.IronIngot.amountRemaining = -50

      expect(shouldShowFix(mockFactory.products[0], mockFactory)).toBe('deficit')
    })
    it('should return null if there\'s a surplus but no demand for the product via export', () => {
      calculatePartMetrics(mockFactory, gameData)
      // Create a surplus
      mockFactory.parts.IronIngot.amountRemaining = 50
      mockFactory.parts.IronIngot.amountRequired = 0

      expect(shouldShowFix(mockFactory.products[0], mockFactory)).toBeNull()
    })
    it('should return surplus if there\'s an surplus', () => {
      calculatePartMetrics(mockFactory, gameData)
      // Create a surplus
      mockFactory.parts.IronIngot.amountRequired = 50

      expect(shouldShowFix(mockFactory.products[0], mockFactory)).toBe('surplus')
    })
    it('should show nothing if it is fully satisfied even with export demands', () => {
      // Add a demand
      const mockFactory2 = newFactory('Iron Plates')

      addInputToFactory(mockFactory2, {
        factoryId: mockFactory.id,
        amount: 100,
        outputPart: 'IronIngot',
      })

      // Set the product to match the demand, thus creating an equilibrium
      mockFactory.products[0].amount = 100

      calculateFactories([mockFactory, mockFactory2], gameData)

      expect(mockFactory.parts.IronIngot.amountRequired).toBe(100)

      expect(shouldShowFix(mockFactory.products[0], mockFactory)).toBeNull()
    })
  })

  describe('shouldShowNotInDemand', () => {
    it('should not show if the product ID is missing', () => {
      expect(shouldShowNotInDemand({} as FactoryItem, mockFactory)).toBe(false)
    })
    it('should show when the product is not in demand', () => {
      addProductToFactory(mockFactory, {
        id: 'IronIngot',
        amount: 100,
        recipe: 'IngotIron',
      })

      calculateFactories([mockFactory], gameData)
      expect(mockFactory.parts.IronIngot.amountRequired).toBe(0)

      expect(shouldShowNotInDemand(mockFactory.products[0], mockFactory)).toBe(true)
    })

    it('should not show when product has internal demand but not export demand', () => {
      addProductToFactory(mockFactory, {
        id: 'IronIngot',
        amount: 100,
        recipe: 'IngotIron',
      })
      addProductToFactory(mockFactory, {
        id: 'IronPlate',
        amount: 100,
        recipe: 'IronPlate',
      })

      calculateFactories([mockFactory], gameData)
      expect(mockFactory.parts.IronIngot.amountRequired).toBe(150)
      expect(mockFactory.parts.IronIngot.amountRequiredExports).toBe(0)
      expect(mockFactory.parts.IronIngot.amountRequiredProduction).toBe(150)

      expect(shouldShowNotInDemand(mockFactory.products[0], mockFactory)).toBe(false)
    })
    it('should not show not in demand chip when product has export demand', () => {
      const mockFactory2 = newFactory('Iron Plates')
      addProductToFactory(mockFactory, {
        id: 'IronIngot',
        amount: 100,
        recipe: 'IngotIron',
      })
      addInputToFactory(mockFactory2, {
        factoryId: mockFactory.id,
        amount: 100,
        outputPart: 'IronIngot',
      })
      calculateFactories([mockFactory, mockFactory2], gameData)

      expect(shouldShowNotInDemand(mockFactory.products[0], mockFactory)).toBe(false)
    })
  })

  describe('fixProduct', () => {
    it('should throw an error if the product ID is missing', () => {
      const mockProduct = {
        id: '',
        amount: 100,
        recipe: 'IngotIron',
      } as FactoryItem
      expect(() => {
        fixProduct(mockProduct, mockFactory)
      }).toThrow('products: fixPart: Product ID is missing!')
    })
    it('should throw if the part is missing', () => {
      const mockProduct = {
        id: 'IronPlate',
        amount: 100,
        recipe: 'IronPlate',
      } as FactoryItem

      // Will fail as the parts haven't been calculated
      expect(() => {
        fixProduct(mockProduct, mockFactory)
      }).toThrow(`products: fixPart: Part data for "${mockProduct.id}" is missing!`)
    })
    it('should correct the product amount if it is incorrect', () => {
      const mockProduct = {
        id: 'CopperIngot',
        amount: 1000,
        recipe: 'IngotCopper',
      }

      addProductToFactory(mockFactory, mockProduct)
      calculateFactories([mockFactory], gameData)

      // Make the part amount now incorrect
      mockFactory.parts.CopperIngot.amountRequired = 123

      // It should be out of sync
      expect(mockFactory.parts.CopperIngot.amountRequired).toBe(123)
      expect(mockFactory.products[1].amount).toBe(1000)

      // Fix the product
      fixProduct(mockFactory.products[1], mockFactory) // This is important to be directly the product as it is in the factory, as it's passed via reference at the UI level

      // It should now be in sync with parts
      expect(mockFactory.parts.CopperIngot.amountRequired).toBe(123)
      expect(mockFactory.products[1].amount).toBe(123)
    })

    describe('fixProduct byproduct handling', () => {
      let factories: Factory[]
      let mockFactory: Factory
      beforeEach(() => {
        factories = create321Scenario().getFactories()
        mockFactory = factories[0]
        calculateFactories(factories, gameData)
      })
      it('should balance HOR correctly when told to trim', () => {
        fixProduct(mockFactory.products[1], mockFactory)

        expect(mockFactory.products[1].amount).toBe(40) // HOR should trim to this, 40 is made by polymer resin, 20 made by plastic
      })

      it('should balance HOR correctly when told to satisfy', () => {
        mockFactory.products[1].amount = 5
        calculateFactories([mockFactory], gameData)

        fixProduct(mockFactory.products[1], mockFactory)

        expect(mockFactory.products[1].amount).toBe(40) // HOR should be satisfied to 40
      })
    })
  })

  describe('fixProductTarget', () => {
    it('should return null if the product ID is missing', () => {
      expect(fixProductTarget({ id: '', amount: 100, recipe: 'IngotIron' } as FactoryItem, mockFactory)).toBeNull()
    })

    it('should return null if the part has not been calculated', () => {
      expect(fixProductTarget({ id: 'IronPlate', amount: 100, recipe: 'IronPlate' } as FactoryItem, mockFactory)).toBeNull()
    })

    it('should report the quantity fixProduct would set', () => {
      addProductToFactory(mockFactory, {
        id: 'CopperIngot',
        amount: 1000,
        recipe: 'IngotCopper',
      })
      calculateFactories([mockFactory], gameData)
      mockFactory.parts.CopperIngot.amountRequired = 123

      expect(fixProductTarget(mockFactory.products[1], mockFactory)).toBe(123)
    })

    it('should count imports against the shortfall', () => {
      // A factory that both imports a part and makes some of it itself. #595: the shortfall
      // ignored the import entirely, so Fix Product asked for the whole requirement again.
      const supplier = newFactory('Ingot Supplier')
      addProductToFactory(supplier, { id: 'IronIngot', amount: 2000, recipe: 'IngotIron' })

      const consumer = newFactory('Plates')
      addProductToFactory(consumer, { id: 'IronPlate', amount: 2000, recipe: 'IronPlate' })
      addProductToFactory(consumer, { id: 'IronIngot', amount: 100, recipe: 'IngotIron' })
      addInputToFactory(consumer, {
        factoryId: supplier.id,
        amount: 1425,
        outputPart: 'IronIngot',
      })
      calculateFactories([supplier, consumer], gameData)

      const product = consumer.products[1]
      const part = consumer.parts.IronIngot
      expect(part.amountSuppliedViaInput).toBe(1425)

      const target = fixProductTarget(product, consumer)

      expect(target).toBe(part.amountRequired - 1425)
      // The "+ Product" path computes the same figure by a different route.
      expect(target).toBe(Math.abs(part.amountRemaining) + product.amount)
    })

    it('should trim to the difference when several factories import the same part', () => {
      // Two oil fields feeding one that also extracts for itself. Local production only has to
      // cover what the imports do not: 5232 needed, 2100 imported, so the product trims to 3132.
      const fieldA = newFactory('Oil Field A', 0, 1)
      addProductToFactory(fieldA, { id: 'LiquidOil', amount: 900, recipe: 'Extract_LiquidOil' })
      const fieldB = newFactory('Oil Field B', 1, 2)
      addProductToFactory(fieldB, { id: 'LiquidOil', amount: 1200, recipe: 'Extract_LiquidOil' })

      const main = newFactory('Oil MegaFac', 2, 3)
      addProductToFactory(main, { id: 'LiquidOil', amount: 5232, recipe: 'Extract_LiquidOil' })
      addProductToFactory(main, { id: 'Plastic', amount: 3488, recipe: 'Plastic' })
      addInputToFactory(main, { factoryId: fieldA.id, outputPart: 'LiquidOil', amount: 900 })
      addInputToFactory(main, { factoryId: fieldB.id, outputPart: 'LiquidOil', amount: 1200 })

      const factories = [fieldA, fieldB, main]
      calculateFactories(factories, gameData)

      expect(main.parts.LiquidOil.amountRequired).toBe(5232)
      expect(main.parts.LiquidOil.amountSuppliedViaInput).toBe(2100)
      expect(shouldShowFix(main.products[0], main)).toBe('surplus')
      expect(fixProductTarget(main.products[0], main)).toBe(3132)

      // And pressing it balances the part exactly, rather than leaving another surplus behind.
      fixProduct(main.products[0], main)
      calculateFactories(factories, gameData)

      expect(main.products[0].amount).toBe(3132)
      expect(main.parts.LiquidOil.amountRemaining).toBe(0)
      expect(shouldShowFix(main.products[0], main)).toBeNull()
    })

    it('should never ask for a negative quantity', () => {
      // Imports well past what the factory needs: trimming the product away entirely still
      // leaves a surplus, so the arithmetic runs negative. A product cannot be made -350 times.
      const supplier = newFactory('Ingot Supplier')
      addProductToFactory(supplier, { id: 'IronIngot', amount: 2000, recipe: 'IngotIron' })

      const consumer = newFactory('Plates')
      addProductToFactory(consumer, { id: 'IronPlate', amount: 100, recipe: 'IronPlate' })
      addProductToFactory(consumer, { id: 'IronIngot', amount: 100, recipe: 'IngotIron' })
      addInputToFactory(consumer, {
        factoryId: supplier.id,
        amount: 500,
        outputPart: 'IronIngot',
      })
      calculateFactories([supplier, consumer], gameData)

      // Trim is offered, so the figure it names has to be one the Qty field can hold.
      expect(shouldShowFix(consumer.products[1], consumer)).toBe('surplus')
      expect(fixProductTarget(consumer.products[1], consumer)).toBe(0)
    })

    it('should agree with what fixProduct actually sets', () => {
      const factories = create321Scenario().getFactories()
      const byproductFac = factories[0]
      calculateFactories(factories, gameData)

      const target = fixProductTarget(byproductFac.products[1], byproductFac)
      fixProduct(byproductFac.products[1], byproductFac)

      expect(byproductFac.products[1].amount).toBe(target)
      expect(target).toBe(40)
    })
  })

  describe('getProduct', () => {
    it('should return a product', () => {
      const result = getProduct(mockFactory, 'IronIngot')
      expect(result).toBeDefined()
      expect(result?.id).toBe('IronIngot')
    })
    it('should return a byproduct even when not told to', () => {
      addProductToFactory(mockFactory, {
        id: 'NonFissibleUranium',
        amount: 1,
        recipe: 'NonFissileUranium',
      })
      calculateFactories([mockFactory], gameData)
      const result = getProduct(mockFactory, 'Water')
      expect(result).toBeDefined()
      expect(result?.id).toBe('Water')
    })
    it('should return a byproduct when explicitly told to', () => {
      addProductToFactory(mockFactory, {
        id: 'NonFissibleUranium',
        amount: 1,
        recipe: 'NonFissileUranium',
      })
      calculateFactories([mockFactory], gameData)
      const result = getProduct(mockFactory, 'Water', false, true)
      expect(result).toBeDefined()
      expect(result?.id).toBe('Water')
    })
    it('should return undefined when the part cannot be found amongst factory products or byproducts', () => {
      expect(getProduct(mockFactory, 'FooBar')).toBeUndefined()
    })
  })

  describe('Update product via byproduct / requirement amounts', () => {
    let factory: Factory
    let product: FactoryItem
    beforeEach(() => {
      vi.spyOn(eventBus, 'emit')

      const factories = create341Scenario().getFactories()
      factory = factories[0]
      product = factory.products[0] // Non-Fissile Uranium, note has byproduct of water

      calculateFactories(factories, gameData)
    })
    afterEach(() => {
      vi.resetAllMocks()
    })

    describe('updateProductAmountViaByproduct', () => {
      const toastEvent = {
        message: 'You cannot set a byproduct to be 0. Setting product amount to 0.1 to prevent calculation errors. <br>If you need to enter 0.x of numbers, use your cursor to do so.',
        type: 'warning',
      }
      it('should throw if byproduct is missing', () => {
        expect(() => {
          updateProductAmountViaByproduct(product, 'NotAByproduct', gameData)
        }).toThrow(`products: updateProductAmountViaByproduct: No byproduct part NotAByproduct found for product ${product.id}!`)
      })
      it('should correctly update the product amount via byproduct', () => {
        if (!product.byProducts) throw new Error('Product has no byproducts')
        product.byProducts[0].amount = 48
        updateProductAmountViaByproduct(product, 'Water', gameData)
        calculateFactories([factory], gameData)

        expect(product.amount).toBe(160)
        expect(product.byProducts[0].amount).toBe(48)
        expect(product.requirements.NuclearWaste.amount).toBe(120)
      })

      it('should prevent negative values', () => {
        if (!product.byProducts) throw new Error('Product has no byproducts')
        product.byProducts[0].amount = -1
        updateProductAmountViaByproduct(product, 'Water', gameData)
        calculateFactories([factory], gameData)

        // Ensure the event bus fired
        expect(eventBus.emit).toHaveBeenCalledWith('toast', toastEvent)

        // Should correct the product amount to 0.1
        expect(product.amount).toBe(0.1)
        expect(product.byProducts[0].amount).toBe(0.03)
        expect(product.requirements.NuclearWaste.amount).toBe(0.075)
      })

      it('should prevent zero values', () => {
        if (!product.byProducts) throw new Error('Product has no byproducts')
        product.byProducts[0].amount = 0
        updateProductAmountViaByproduct(product, 'Water', gameData)
        calculateFactories([factory], gameData)

        // Ensure the event bus fired
        expect(eventBus.emit).toHaveBeenCalledWith('toast', toastEvent)

        // Should correct the product amount to 0.1
        expect(product.amount).toBe(0.1)
        expect(product.byProducts[0].amount).toBe(0.03)
        expect(product.requirements.NuclearWaste.amount).toBe(0.075)
      })
    })
    describe('updateProductAmountByRequirement', () => {
      const toastEvent = {
        message: 'You cannot set an ingredient to be 0. Setting product amount to 0.1 to prevent calculation errors. <br>If you need to enter 0.x of numbers, use your cursor to do so.',
        type: 'warning',
      }
      it('should throw if ingredient is missing', async () => {
        await expect(updateProductAmountViaRequirement(product, 'NotAnIngredient')).rejects.toThrow(`products: updateProductAmountByRequirement: No ingredient part NotAnIngredient found for product ${product.id}!`)
      })
      it('should correctly update the product amount via requirement', () => {
        product.requirements.Silica.amount = 100
        updateProductAmountViaRequirement(product, 'Silica')
        calculateFactories([factory], gameData)

        expect(product.amount).toBe(200)
        expect(product.requirements.Silica.amount).toBe(100)
        expect(product.requirements.NitricAcid.amount).toBe(60)
      })
      it('should prevent negative values', () => {
        product.requirements.Silica.amount = -123
        updateProductAmountViaRequirement(product, 'Silica')
        calculateFactories([factory], gameData)

        // Ensure the event bus fired
        expect(eventBus.emit).toHaveBeenCalledWith('toast', toastEvent)

        // Should correct the product amount to 0.1
        expect(product.amount).toBe(0.1)
        expect(product.requirements.NuclearWaste.amount).toBe(0.075)
        expect(product.requirements.Silica.amount).toBe(0.05)
      })

      it('should prevent zero values', () => {
      // Reset the mock to ensure a clean slate
        if (!product.byProducts) throw new Error('Product has no byproducts')
        product.requirements.Silica.amount = 0
        updateProductAmountViaRequirement(product, 'Silica')
        calculateFactories([factory], gameData)

        // Ensure the event bus fired
        expect(eventBus.emit).toHaveBeenCalledWith('toast', toastEvent)

        // Should correct the product amount to 0.1
        expect(product.amount).toBe(0.1)
        expect(product.requirements.NuclearWaste.amount).toBe(0.075)
        expect(product.requirements.Silica.amount).toBe(0.05)
      })
    })
  })

  describe('getProductQtyByAmount', () => {
    let mockProduct: FactoryItem
    let mockGameData = JSON.parse(JSON.stringify(gameData))
    beforeEach(() => {
      mockProduct = { id: 'Cement', amount: 100, recipe: 'Concrete' } as FactoryItem
      mockGameData = JSON.parse(JSON.stringify(gameData))
    })
    it('should throw if no recipe is found', () => {
      const mockProduct = { id: 'IronIngot', amount: 100, recipe: 'ThisDoesNotExist' } as FactoryItem
      expect(() => {
        getProductAmountByPart(mockProduct, 'ThisDoesNotExist', 'requirement', 1234, gameData)
      }).toThrow(`products: getProductQtyByAmount: No recipe found for product ${mockProduct.id}`)
    })

    it('should return the correct product quantity for a requirement', () => {
      expect(getProductAmountByPart(mockProduct, 'Stone', 'requirement', 600, gameData)).toBe(200)
    })

    it('should return the correct product quantity for a byproduct', () => {
      mockProduct = {
        id: 'NonFissibleUranium',
        amount: 1,
        recipe: 'NonFissileUranium',
      } as FactoryItem
      expect(getProductAmountByPart(mockProduct, 'Water', 'byproduct', 12, gameData)).toBe(40)
    })

    it('should return 0.1 if no recipe amount could be found or is negative', () => {
      // Change the recipe perMin to be 0
      const concreteRecipe = getRecipe('Concrete', mockGameData)
      if (!concreteRecipe) throw new Error('Recipe not found')
      concreteRecipe.ingredients[0].perMin = 0

      expect(getProductAmountByPart(mockProduct, 'Stone', 'requirement', 1234, mockGameData)).toBe(0.1)
    })
  })

  describe('recipeByProductPerMin', () => {
    it('should throw when a byproduct is not present in a recipe', () => {
      const recipe = getRecipe('Concrete', gameData)
      if (!recipe) throw new Error('Recipe not found')
      expect(() =>
        recipeByproductPerMin('FooPart', recipe)
      ).toThrow(`products: recipeByproductPerMin: No byproduct found for part FooPart in recipe ${recipe.id}`)
    })
  })

  describe('recipeIngredientPerMin', () => {
    it('should throw when a ingredient is not present in a recipe', () => {
      const recipe = getRecipe('Concrete', gameData)
      if (!recipe) throw new Error('Recipe not found')
      expect(() =>
        recipeIngredientPerMin('FooPart', recipe)
      ).toThrow(`products: recipeIngredientPerMin: No ingredient found for part FooPart in recipe ${recipe.id}!`)
    })
  })

  describe('isPartByProductOfRecipe', () => {
    it('should detect if a part is a byproduct of a recipe', () => {
      expect(isPartByProductOfRecipe('HeavyOilResidue', 'Rubber', gameData)).toBe(true)
      expect(isPartByProductOfRecipe('Water', 'Battery', gameData)).toBe(true)
      expect(isPartByProductOfRecipe('SulfuricAcid', 'UraniumCell', gameData)).toBe(true)
    })

    it('should not incorrectly detect a byproduct-able part being a byproduct if it is an actual product', () => {
      // Check it's not detecting legitimate parts as byproducts
      expect(isPartByProductOfRecipe('UraniumCell', 'UraniumCell', gameData)).toBe(false)

      // Check if it's not detecting itself being a byproduct of other recipes when it is an product in it's own right
      expect(isPartByProductOfRecipe('Water', 'UnpackageWater', gameData)).toBe(false)
      expect(isPartByProductOfRecipe('SulphuricAcid', 'SulfuricAcid', gameData)).toBe(false)
    })
  })

  describe('byProductAsProductCheck', () => {
    afterEach(() => {
      vi.resetAllMocks()
    })
    it('should correctly swap out a byproduct recipe for a product recipe', () => {
      const product = {
        id: 'HeavyOilResidue',
        amount: 100,
        recipe: 'Rubber',
      } as FactoryItem

      byProductAsProductCheck(product, gameData)

      expect(product).toEqual({
        id: product.recipe,
        amount: 100,
        recipe: product.recipe,
      })
    })

    it('should not affect already correct recipes', () => {
      const product = {
        id: 'Water',
        amount: 100,
        recipe: 'UnpackageWater',
      } as FactoryItem

      byProductAsProductCheck(product, gameData)

      expect(product).toEqual({
        id: product.id,
        amount: 100,
        recipe: product.recipe,
      })
    })

    it('should emit an event to the user when it has changed', () => {
      const product = {
        id: 'HeavyOilResidue',
        amount: 100,
        recipe: 'Rubber',
      } as FactoryItem
      vi.spyOn(eventBus, 'emit')

      byProductAsProductCheck(product, gameData)

      expect(eventBus.emit).toHaveBeenCalledWith('toast', {
        message: 'The chosen Byproduct <b>Heavy Oil Residue</b> was swapped for the producing Product <b>Rubber</b>.<br>Update the Byproduct ingredient on <b>Rubber</b> for the desired item quantity.',
        type: 'info',
        timeout: 10000,
      })
    })
  })

  describe('building groups', () => {
    it('when a product is added, the correct building count and underclock should be applied', () => {
      const mockFactory = newFactory('Batteries')
      addProductToFactory(mockFactory, {
        id: 'Battery',
        amount: 1,
        recipe: 'Battery',
      })
      const product = mockFactory.products[0]
      const buildingGroup = product.buildingGroups[0]

      expect(buildingGroup).toBeDefined()

      expect(buildingGroup.buildingCount).toBe(1)
      expect(buildingGroup.overclockPercent).toBe(5)
    })
  })

  describe('increaseProductQtyViaBuilding', () => {
    let product: FactoryItem

    beforeEach(() => {
      product = mockFactory.products[0]
      // The item is authoritative on a bare recalc, so drive the requirement via the amount
      product.amount = 120 // 4 buildings
      calculateFactories([mockFactory], gameData)
      expect(product.buildingRequirements.amount).toBe(4)
      product.buildingGroupItemSync = true // Enable building group sync
    })

    it('should change the product quantity when building count has changed', () => {
      product.buildingRequirements.amount = 10

      increaseProductQtyViaBuilding(product, mockFactory, gameData)

      expect(product.amount).toBe(300)
    })

    it('should rebalance building groups when sync is enabled', () => {
      product.buildingRequirements.amount = 10
      product.buildingGroups[0].buildingCount = 1

      // First test with just one group
      increaseProductQtyViaBuilding(product, mockFactory, gameData)

      expect(product.buildingGroups[0].buildingCount).toBe(10)

      // Add another group and expect it to be balanced
      addBuildingGroup(product, ItemType.Product, mockFactory)
      product.buildingGroupItemSync = true // Re-enable as it's disabled when a new group added

      product.buildingRequirements.amount = 14
      increaseProductQtyViaBuilding(product, mockFactory, gameData)

      expect(product.buildingGroups[0].buildingCount).toBe(7)
      expect(product.buildingGroups[1].buildingCount).toBe(7)
    })

    it('should NOT rebalance building groups when sync is disabled', () => {
      product.buildingRequirements.amount = 20
      product.buildingGroups[0].buildingCount = 1

      // First test with just one group
      increaseProductQtyViaBuilding(product, mockFactory, gameData)

      expect(product.buildingGroups[0].buildingCount).toBe(20)

      // Add another group and expect it to NOT be balanced
      addBuildingGroup(product, ItemType.Product, mockFactory)

      product.buildingRequirements.amount = 100
      increaseProductQtyViaBuilding(product, mockFactory, gameData)

      expect(product.buildingGroups[0].buildingCount).toBe(20) // Set by first test
      expect(product.buildingGroups[1].buildingCount).toBe(1) // Created with the default of 1, never rebalanced
    })
  })

  describe('reverse-solve round-trips', () => {
    // Typing a whole-number ingredient quantity reverse-solves the product amount, which
    // is often a repeating decimal (1234 oil -> 822.666... plastic). Capped at 3dp, the
    // recomputed ingredient used to come back a rounding-hair off (1234.001 / 1233.999);
    // the near-integer snap must return exactly what the user typed.
    let mockFactory: Factory
    let product: FactoryItem

    beforeEach(() => {
      mockFactory = newFactory('Round trip factory')
      addProductToFactory(mockFactory, {
        id: 'Plastic',
        amount: 20,
        recipe: 'Plastic', // 30 LiquidOil/min -> 20 Plastic/min
      })
      product = mockFactory.products[0]
      calculateFactories([mockFactory], gameData)
    })

    it('should return exactly the typed ingredient amount after the recalculation', async () => {
      product.requirements.LiquidOil.amount = 1234
      await updateProductAmountViaRequirement(product, 'LiquidOil')
      calculateFactories([mockFactory], gameData)

      expect(product.amount).toBe(822.667)
      expect(product.requirements.LiquidOil.amount).toBe(1234)
    })

    it('should snap a legacy under-rounded amount up to the whole ingredient number', () => {
      // 822.666 x 1.5 = 1233.999 — the down-rounded flavour of the same artifact.
      product.amount = 822.666
      calculateFactories([mockFactory], gameData)

      expect(product.requirements.LiquidOil.amount).toBe(1234)
    })
  })
})

// #821: build Modular Frames from the satisfaction panel, adding each shortage with +Product in
// the order the panel lists them, then Satisfy the products that came out short. Every group has
// to follow its product, the mine included — mines used to start unsynced, so the Iron Ore
// quantity moved to 480/min and its seven miners stayed at 390.
describe('issue 821: building groups follow products added from the satisfaction panel', () => {
  let factory: Factory
  const recalculate = () => calculateFactories([factory], gameData)
  const product = (part: string) => factory.products.find(p => p.id === part) as FactoryItem

  beforeEach(() => {
    factory = newFactory('Modular Frames')
    addProductToFactory(factory, { id: 'ModularFrame', amount: 20, recipe: 'ModularFrame' })
    recalculate()

    const recipes: Record<string, string> = {
      IronPlateReinforced: 'IronPlateReinforced',
      IronRod: 'IronRod',
      IronPlate: 'IronPlate',
      IronScrew: 'Screw',
      IronIngot: 'IngotIron',
      OreIron: 'Extract_OreIron',
    }
    for (const [part, recipe] of Object.entries(recipes)) {
      addProductToFactory(factory, { id: part, amount: Math.abs(factory.parts[part].amountRemaining), recipe })
      recalculate()
    }

    // Screws were added after Iron Rods, so the rods (and everything under them) come out short.
    for (const part of ['IronRod', 'IronIngot', 'OreIron']) {
      fixProduct(product(part), factory)
      recalculate()
    }
  })

  it('satisfies every part', () => {
    expect(factory.parts.OreIron.amountRemaining).toBe(0)
    expect(product('OreIron').amount).toBe(480)
  })

  it('keeps the mine\'s miners in step with its quantity', () => {
    const ore = product('OreIron')

    expect(ore.buildingGroupItemSync).toBe(true)
    expect(ore.buildingGroups[0].buildingCount).toBe(8)
    expect(ore.buildingGroups[0].overclockPercent).toBe(100)
    expect(ore.buildingGroupsHaveProblem).toBe(false)
  })

  it('leaves no product with a building group problem', () => {
    expect(factory.products.filter(p => p.buildingGroupsHaveProblem).map(p => p.id)).toEqual([])
  })
})
