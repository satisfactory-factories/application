<template>
  <div
    v-for="(product, productIndex) in shownProducts"
    :id="productRowId(factory.id, product.id)"
    :key="productIndex"
    class="factory-item px-4 my-2 border-md rounded sub-card"
    :class="{ warning: hasUnhandledByproduct(product) }"
    data-testid="product-row"
  >
    <!-- A status chip names the part, so a byproduct needs an anchor of its own or the jump has
         nowhere to land. Zero-height and at the top of the row, so it scrolls to the row. -->
    <div
      v-for="byProduct in product.byProducts ?? []"
      :id="productRowId(factory.id, byProduct.id)"
      :key="`anchor-${byProduct.id}`"
      class="status-anchor"
    />
    <div class="factory-item-controls">
      <v-btn
        :color="product.displayOrder === 0 ? 'grey-darken-3' : 'primary'"
        :disabled="product.displayOrder === 0"
        icon="fas fa-arrow-up"
        size="small"
        variant="flat"
        @click="updateProductOrder('up', product)"
      />
      <v-btn
        :color="product.displayOrder === factory.products.length - 1 ? 'grey-darken-3' : 'primary'"
        :disabled="product.displayOrder === factory.products.length - 1"
        icon="fas fa-arrow-down"
        size="small"
        variant="flat"
        @click="updateProductOrder('down', product)"
      />
      <v-btn
        :id="`${factory.id}-item-${productIndex}-delete`"
        color="red"
        icon="fas fa-trash"
        size="small"
        variant="flat"
        @click="deleteProduct(productIndex, factory)"
      />
    </div>
    <div class="selectors mt-3 mb-2 d-flex flex-column flex-md-row ga-3">
      <div v-if="factory.checklistEnabled" class="input-row d-flex align-center">
        <!-- Keyed on the checked value itself (mirrors PlannerFactoryChecklist.vue and
             PlannerFactorySatisfactionItems.vue's export tick, #592/#593): a `preventDefault()`-
             cancelled checkbox click can lose a race against the browser's own revert-to-pre-click
             step, leaving the tick visually stuck even though the underlying state did flip. Keying
             on the value forces Vue to mount a fresh element at the new value instead of patching
             the (possibly just-reverted) old one. -->
        <input
          :key="`${product.id}-${!!product.completed}`"
          :checked="!!product.completed"
          class="checklist-tick"
          :class="{ desynced: isProductChecklistDesynced(product) }"
          :title="checklistTickTitle(productChecklistDesync(product), 'Mark this product as built')"
          type="checkbox"
          @click.prevent="toggleChecklistProductTree(factory, product)"
        >
      </div>
      <div class="input-row d-flex align-center">
        <span v-show="!product.id" class="mr-2">
          <i class="fas fa-cube" style="width: 32px; height: 32px" />
        </span>
        <span v-if="product.id" class="mr-2">
          <game-asset
            :key="product.id"
            clickable
            height="42px"
            :subject="product.id"
            type="item"
            width="42px"
          />
        </span>
        <v-autocomplete
          :id="`${factory.id}-${product.id}-item`"
          v-model="product.id"
          hide-details
          :items="autocompletePartItems"
          label="Item"
          :max-width="productSelectionWidth"
          variant="outlined"
          :width="productSelectionWidth"
          @update:model-value="updateProductSelection(product, factory)"
        />
      </div>
      <div class="input-row d-flex align-center">
        <i class="fas fa-hat-chef mr-2" style="width: 32px; height: 32px" />
        <recipe-picker
          :id="`${factory.id}-${product.id}-recipe`"
          v-model="product.recipe"
          :disabled="!product.id"
          :max-width="recipeSelectionWidth"
          :part="product.id"
          :width="recipeSelectionWidth"
          @update:model-value="updateRecipe(product, factory)"
        />
      </div>
      <div class="input-row d-flex align-center">
        <v-number-input
          :id="`${factory.id}-${product.id}-amount`"
          v-model="product.amount"
          control-variant="stacked"
          hide-details
          label="Qty /min"
          variant="outlined"
          :width="smAndDown ? undefined : '130px'"
          @update:model-value="updateProductQty(product, factory)"
        />
        <debounce-spinner :active="debouncingProduct === product.id && debouncing === 'amount'" />
      </div>
      <!-- Right beside the Qty it contradicts. With Sync off the planner works everything out from
           the Qty, so this is the only figure on the row that says what the factory really makes. -->
      <tooltip
        v-if="asBuiltOutput(product) !== null"
        classes="align-self-center"
        :text="asBuiltTooltip(product)"
      >
        <v-chip
          :id="`${factory.id}-${product.id}-as-built`"
          class="sf-chip small red"
        >
          <i class="fas fa-layer-group mr-1" />Groups make {{ formatNumber(asBuiltOutput(product) ?? 0) }}/min<i class="fas fa-info-circle ml-1" />
        </v-chip>
      </tooltip>
      <!-- In a chain (lines feeding each other, like Recycled Plastic and Recycled Rubber) one press
           sets every line in it, so the button says "chain" and carries a darker panel beneath it,
           joined on as one element, naming every line it sets. -->
      <tooltip
        v-show="shouldShowFix(product, factory) == 'deficit'"
        classes="align-self-center"
        :disabled="chainPartners(product, factory).length === 0"
        :text="chainTooltip(product, factory)"
      >
        <div class="d-flex flex-column">
          <v-btn
            :class="chainPartners(product, factory).length ? 'chain-fix-button' : 'rounded'"
            color="green"
            prepend-icon="fas fa-arrow-up"
            @click="doFixProduct(product, factory)"
          >{{ chainPartners(product, factory).length ? 'Satisfy chain' : `Satisfy${fixTargetLabel(product, factory)}` }}</v-btn>
          <div
            v-if="chainPartners(product, factory).length"
            :id="`${factory.id}-${product.id}-chain-caption`"
            class="chain-fix-panel satisfy text-caption"
          >
            <div v-for="(captionLine, i) in chainCaption(product, factory)" :key="i">{{ captionLine }}</div>
          </div>
        </div>
      </tooltip>
      <tooltip
        v-show="shouldShowFix(product, factory) == 'surplus'"
        classes="align-self-center"
        :disabled="!isImportShortfallTrim(product, factory) && chainPartners(product, factory).length === 0"
        :text="chainPartners(product, factory).length ? chainTooltip(product, factory) : 'This factory imports this item as well as making it, so it only has to produce what the imports don\'t cover.<br>Trimming sets the quantity to that difference and leaves the imports alone.'"
      >
        <div class="d-flex flex-column">
          <v-btn
            :class="chainPartners(product, factory).length ? 'chain-fix-button' : 'rounded'"
            color="yellow"
            prepend-icon="fas fa-arrow-down"
            size="default"
            @click="doFixProduct(product, factory)"
          >{{ trimLabel(product, factory) }}</v-btn>
          <div
            v-if="chainPartners(product, factory).length"
            class="chain-fix-panel trim text-caption"
          >
            <div v-for="(captionLine, i) in chainCaption(product, factory)" :key="i">{{ captionLine }}</div>
          </div>
        </div>
      </tooltip>
      <v-chip v-if="shouldShowInternal(product, factory)" class="align-self-center sf-chip small green">
        <i class="fas fa-industry mr-1" />Internal
      </v-chip>
      <tooltip
        v-if="isEndProduct(factory, product.id)"
        classes="align-self-center"
        text="Nothing in the game consumes this item, so it is the end of its chain.<br>The planner assumes you deliver it to the Space Elevator, or sink it."
      >
        <v-chip class="sf-chip small blue">
          <i class="fas fa-flag-checkered mr-1" />End product<i class="fas fa-info-circle ml-1" />
        </v-chip>
      </tooltip>
      <!-- Ignored from the Satisfaction row's Ignore tick, where the choice can be undone; here it
           only reads back, stood down the same way. -->
      <tooltip
        v-if="shouldShowNotInDemand(product, factory)"
        classes="align-self-center"
        :text="isNoDemandIgnored(factory, product.id)
          ? 'You have chosen to ignore this note, so it no longer counts against the factory.<br>Untick Ignore on this item in the Satisfaction section to bring it back.'
          : 'There are no factories or AWESOME Sinks that consume this item, so it is in effect dead.<br>Add a sink or export it to resolve this.<br>If that is deliberate, tick Ignore on this item in the Satisfaction section.'"
      >
        <v-chip class="sf-chip small" :class="isNoDemandIgnored(factory, product.id) ? 'status-note-ignored' : 'status-note'">
          {{ isNoDemandIgnored(factory, product.id) ? 'No demand ignored' : 'No demand' }}<i class="fas fa-info-circle ml-1" />
        </v-chip>
      </tooltip>
    </div>
    <div
      v-if="product.recipe"
      class="text-body-1 mb-2"
    >
      <div
        v-if="product.byProducts && product.byProducts.length > 0"
        class="d-flex align-center"
      >
        <p class="mr-2">Byproduct:</p>
        <template
          v-for="byProduct in product.byProducts"
          :key="byProduct.id"
        >
          <v-chip class="sf-chip input unit byproduct">
            <tooltip :text="getPartDisplayName(byProduct.id)">
              <game-asset clickable :subject="String(byProduct.id)" type="item" />
            </tooltip>
            <v-number-input
              v-model="byProduct.amount"
              class="inline-inputs ml-0"
              control-variant="stacked"
              density="compact"
              hide-details
              hide-spin-buttons
              :min="0"
              :name="`${product.id}.byProducts.${byProduct.id}`"
              :product="product.id"
              width="120px"
              @update:model-value="setProductQtyByByproduct(product, byProduct.id)"
            />
            <span>/min</span>
            <debounce-spinner :active="pendingRecalc === `${product.id}-bp-${byProduct.id}`" />
          </v-chip>
          <v-chip v-if="shouldShowInternal(byProduct, factory)" class="sf-chip small green">
            <i class="fas fa-industry mr-1" />Internal
          </v-chip>
          <tooltip
            v-if="isPotentialBlockage(factory, byProduct.id)"
            text="Nothing consumes this byproduct, so it will back up and stall the buildings making it unless you sink it.<br>Blending it into a recipe that consumes it, or exporting it, works too. Support for sinking is coming in a future update."
          >
            <v-chip class="sf-chip small status-note">
              <i class="fas fa-exclamation-triangle mr-1" />Potential blockage<i class="fas fa-info-circle ml-1" />
            </v-chip>
          </tooltip>
          <tooltip
            v-if="isUnhandledByproduct(factory, byProduct.id)"
            text="Nothing consumes this byproduct and the AWESOME Sink will not take it, so it fills the machine's output and stalls the buildings making it.<br>Blend it into a recipe that consumes it, or export it to a factory that will."
          >
            <v-chip class="sf-chip small status-warning">
              <i class="fas fa-exclamation-triangle mr-1" />Unhandled byproduct<i class="fas fa-info-circle ml-1" />
            </v-chip>
          </tooltip>
        </template>
      </div>
      <div
        v-if="Object.keys(product.requirements).length > 0 || product.buildingRequirements"
        class="d-flex flex-wrap align-center mb-1"
      >
        <p class="mr-2">Requires:</p>
        <!-- Extraction products span several marks of extractor across their groups, so a
             single building with an editable count would be a lie. Show what the groups
             actually add up to instead; the counts are edited per group. -->
        <template v-if="extractorCounts(product).length > 0">
          <v-chip
            v-for="extractor in extractorCounts(product)"
            :key="`${product.id}-${extractor.building}`"
            class="sf-chip building"
            variant="tonal"
          >
            <game-asset clickable :subject="extractor.building" type="building" />
            <span class="ml-2">
              <b>{{ getBuildingDisplayName(extractor.building) }}</b>: {{ extractor.amount }}
            </span>
          </v-chip>
        </template>
        <v-chip
          v-else
          class="sf-chip building input"
          variant="tonal"
        >
          <game-asset :key="`${product.id}-${product.buildingRequirements.name}`" clickable :subject="product.buildingRequirements.name" type="building" />
          <span>
            <b>{{ getBuildingDisplayName(product.buildingRequirements.name) }}</b>
          </span>
          <v-number-input
            :id="`${factory.id}-${product.id}-building-count`"
            class="inline-inputs ml-2"
            control-variant="stacked"
            density="compact"
            hide-details
            hide-spin-buttons
            :model-value="formatNumberFully(product.buildingRequirements.amount)"
            :product="product.id"
            width="100px"
            @update:model-value="changeBuildingAmountInput(product, $event)"
          />
          <debounce-spinner :active="pendingRecalc === `${product.id}-buildings`" />
        </v-chip>
        <v-chip
          class="sf-chip consumption"
          variant="tonal"
        >
          <i class="fas fa-bolt" />
          <i class="fas fa-minus" />
          <span class="ml-2">{{ productPowerConsumed(product) }}</span>
          <template v-if="productHasVariablePower(product)">
            <span class="ml-1">({{ formatMw(productPowerRange(product).min) }} – {{ formatMw(productPowerRange(product).max) }})</span>
            <tooltip-info text="This building's power draw oscillates between a minimum and maximum over the recipe cycle. The main figure is the average." />
          </template>
        </v-chip>
        <v-chip
          v-for="(requirement, part) in product.requirements"
          :key="`ingredients-${part}`"
          class="sf-chip input unit"
          :class="factory.parts[part].isRaw ? 'cyan': 'blue'"
          variant="tonal"
        >
          <tooltip :text="getPartDisplayName(part)">
            <game-asset clickable :subject="String(part)" type="item" />
          </tooltip>
          <v-number-input
            :id="`${factory.id}-${product.id}-${part}-amount`"
            v-model="requirement.amount"
            class="inline-inputs ml-0"
            control-variant="stacked"
            density="compact"
            hide-details
            hide-spin-buttons
            :min="0"
            :product="product.id"
            width="120px"
            @update:model-value="setProductQtyByRequirement(product, part.toString())"
          />
          <span>/min</span>
          <debounce-spinner :active="pendingRecalc === `${product.id}-req-${part}`" />
        </v-chip>
      </div>
    </div>
    <!-- Hidden entirely until the product has a valid item + recipe — an
         inert bar for a half-configured product is just noise. -->
    <building-groups-section
      v-if="product.id && product.recipe"
      :building="product.buildingRequirements.name"
      :factory="factory"
      :id-prefix="`${factory.id}-${product.id}`"
      :item="product"
      :type="ItemType.Product"
    />
  </div>
</template>

<script setup lang="ts">
  import {
    byProductAsProductCheck,
    fixProduct,
    fixProductTarget,
    increaseProductQtyViaBuilding,
    isImportShortfallTrim,
    productRowId,
    shouldShowFix,
    shouldShowInternal,
    shouldShowNotInDemand,
    updateProductAmountViaByproduct,
    updateProductAmountViaRequirement,
  } from '@/utils/factory-management/products'
  import { isEndProduct, isPotentialBlockage, isUnhandledByproduct } from '@/utils/factory-management/status'
  import { isNoDemandIgnored } from '@/utils/factory-management/disposal'
  import {
    checklistTickTitle,
    isProductChecklistDesynced,
    productChecklistDesync,
    toggleChecklistProductTree,
  } from '@/utils/factory-management/checklist'
  import { getPartDisplayName } from '@/utils/helpers'
  import { loopChainPartners } from '@/utils/factory-management/product-loops'
  import { fixTargetSuffix, formatMw, formatNumber, formatNumberFully } from '@/utils/numberFormatter'
  import { getAsBuiltOutput } from '@/utils/factory-management/building-groups/as-built'
  import { Factory, FactoryItem, ItemType } from '@/interfaces/planner/FactoryInterface'
  import { useGameDataStore } from '@/stores/game-data-store'
  import { useDisplay } from 'vuetify'
  import { deleteItem, getBuildingDisplayName, getRecipe } from '@/utils/factory-management/common'
  import { getGroupExtractor, isExtractionRecipe, isPlainExtraction } from '@/utils/factory-management/building-groups/extraction'
  import { computed, inject, ref } from 'vue'
  import type { Ref } from 'vue'
  import { FACTORY_RENDER_STAGE, FIRST_PRODUCT_ROWS } from '@/components/planner/factory-render-stage'
  import { debounce } from '@/components/planner/products/ItemCommon'
  import { afterRender, useDebouncedAction } from '@/composables/useDebouncedAction'
  import eventBus from '@/utils/eventBus'

  const updateFactory = inject('updateFactory') as (factory: Factory) => void
  // While the planner is fading a factory in, only the first few rows mount; the rest follow on
  // the next frame after the fade (see PlannerFactory's stages). Anywhere else, every row at once.
  const renderStage = inject<Ref<number>>(FACTORY_RENDER_STAGE, ref(Infinity))
  const shownProducts = computed(() =>
    renderStage.value >= 1 ? props.factory.products : props.factory.products.slice(0, FIRST_PRODUCT_ROWS)
  )
  const updateOrder = inject('updateOrder') as (list: any[], direction: string, item: any) => void

  const debouncing = ref('')
  const debouncingProduct = ref('')
  // Secondary inputs (ingredients, byproducts, building count): the value mutation
  // lands instantly, only the whole-plan recalculation is debounced behind this.
  const { debouncing: pendingRecalc, runDebounced } = useDebouncedAction()

  const { smAndDown, mdAndDown } = useDisplay()
  const {
    getDefaultRecipeForPart,
    getGameData,
  } = useGameDataStore()

  const gameData = getGameData()

  const props = defineProps<{
    factory: Factory;
  }>()

  // Takes the whole row amber, so a warning chip halfway down a long product list is attached to
  // something rather than floating.
  const hasUnhandledByproduct = (product: FactoryItem) =>
    (product.byProducts ?? []).some(byProduct => isUnhandledByproduct(props.factory, byProduct.id))

  const productSelectionWidth = computed(() => {
    let width = '300px'
    if (mdAndDown.value) {
      width = '275px'
    }
    if (smAndDown.value) {
      width = '200px'
    }

    return width
  })

  const recipeSelectionWidth = computed(() => {
    let width = '300px'
    if (mdAndDown.value) {
      width = '275px'
    }
    if (smAndDown.value) {
      width = '200px'
    }

    return width
  })

  const deleteProduct = (index: number, factory: Factory) => {
    deleteItem(index, ItemType.Product, factory)
    updateFactory(factory)
  }

  // Mines only: how many of each extractor the product's groups add up to, because a mine spans
  // several marks and one editable count would be a lie. Empty for everything else — including
  // plain extraction like water, which is a single building at a flat rate and takes the ordinary
  // editable row.
  const extractorCounts = (product: FactoryItem) => {
    if (!isExtractionRecipe(product.recipe) || isPlainExtraction(product.recipe)) {
      return []
    }

    const counts = new Map<string, number>()
    product.buildingGroups.forEach(group => {
      const building = getGroupExtractor(group, product.recipe)
      counts.set(building, (counts.get(building) ?? 0) + group.buildingCount)
    })

    return [...counts].map(([building, amount]) => ({ building, amount }))
  }

  const updateProductSelection = (product: FactoryItem, factory: Factory) => {
    // If Uranium Waste or Plutonium Waste are selected, alert the user, and remove it.

    if (product.id === 'NuclearWaste' || product.id === 'PlutoniumWaste') {
      alert('Uranium and Plutonium Waste are created by adding a Power Generator (and adding a Nuclear Power Plant). This product will now be cleared.')
      product.recipe = ''
      product.id = ''
      return
    }

    product.recipe = getDefaultRecipeForPart(product.id)

    if (product.recipe) {
      const recipe = getRecipe(product.recipe, gameData)
      if (!recipe) {
        console.warn(`Product: Unable to get recipe for ${product.id}!`)
        product.amount = 1
      } else {
        product.amount = recipe.products[0].perMin
      }
    }

    // Blow the building groups away, updateFactory will regenerate them
    product.buildingGroups = []

    byProductAsProductCheck(product, gameData)

    updateFactory(factory)
  }

  const updateRecipe = (product: FactoryItem, factory: Factory) => {
    byProductAsProductCheck(product, gameData)

    // Blow the building groups away, updateFactory will regenerate them
    product.buildingGroups = []

    updateFactory(factory)
  }

  let updateQtyCallCounter = 0
  const updateProductQty = async (product: FactoryItem, factory: Factory) => {
    if (product.amount === 0) {
      // The user may be typing a decimal point starting with zero, so leave them alone
      return
    }

    // Negative amounts break the calculations, clamp them to a sane minimum.
    if (product.amount < 0) {
      product.amount = 1
    }

    // Get a unique call ID for the update
    const callId = ++updateQtyCallCounter
    console.log('updateProductQty: callId', callId)

    // Show debouncing to user
    debouncingProduct.value = product.id
    debouncing.value = 'amount'

    // Copy the input value
    const oldAmount = formatNumberFully(JSON.parse(JSON.stringify(product.amount)))

    await debounce()

    // If the call ID is not the latest, ignore this call
    if (callId !== updateQtyCallCounter) {
      console.log('updateProductQty: ignoring call as not latest', callId)
      return
    }

    updateFactory(factory)
    // Hold the spinner until the recalc's DOM updates have painted so its exit
    // animation runs on an idle frame instead of mid-jank.
    await afterRender()
    if (callId === updateQtyCallCounter) {
      debouncing.value = ''
      debouncingProduct.value = ''
    }

    const newAmount = formatNumberFully(product.amount)

    console.log('amounts', oldAmount, newAmount, oldAmount !== newAmount)

    // If the amount was not what the user entered, show a toast
    if (oldAmount !== newAmount) {
      eventBus.emit('toast', {
        message: `Amount you entered is incalculable under current conditions e.g. building group could not be split evenly. Updated to closest possible.`,
        type: 'warning',
        timeout: 3000,
      })
    }
  }

  // Enables the user to move the order of the byproduct up or down
  const updateProductOrder = (direction: 'up' | 'down', product: FactoryItem) => {
    updateOrder(props.factory.products, direction, product)
  }

  const setProductQtyByByproduct = (product: FactoryItem, part: string) => {
    const productAmount = product.byProducts?.find(bp => bp.id === part)?.amount ?? 0
    if (productAmount === 0) {
      // The user may be typing a decimal point starting with zero, so leave them alone
      return
    }
    // Even the local reverse-solve waits for the debounce — running it per keystroke
    // updates dependent displays (and triggers renders) while the user is still typing.
    runDebounced(`${product.id}-bp-${part}`, () => {
      updateProductAmountViaByproduct(product, part, gameData)
      updateFactory(props.factory)
    }).catch(error => console.error('Product: debounced update failed', error))
  }

  const setProductQtyByRequirement = (product: FactoryItem, part: string) => {
    if (product.requirements[part].amount === 0) {
      // The user may be typing a decimal point starting with zero, so leave them alone
      return
    }
    runDebounced(`${product.id}-req-${part}`, () => {
      updateProductAmountViaRequirement(product, part)
      updateFactory(props.factory)
    }).catch(error => console.error('Product: debounced update failed', error))
  }

  const changeBuildingAmount = (product: FactoryItem) => {
    if (product.buildingRequirements.amount === 0) {
      // The user may be typing a decimal point starting with zero, so leave them alone
      return
    }

    runDebounced(`${product.id}-buildings`, () => {
      increaseProductQtyViaBuilding(product, props.factory, gameData)
      updateFactory(props.factory)
    }).catch(error => console.error('Product: debounced update failed', error))
  }

  // The input displays a formatted value (the raw one carries float noise like
  // 1.3333333333333333), so user edits must be written back to the data here.
  const changeBuildingAmountInput = (product: FactoryItem, value: number | string) => {
    product.buildingRequirements.amount = Number(value)
    changeBuildingAmount(product)
  }

  const doFixProduct = (product: FactoryItem, factory: Factory) => {
    fixProduct(product, factory)
    updateFactory(factory)
  }

  // What Satisfy/Trim would set the Qty to, appended to the button so the figure is visible
  // before the press rather than only after it.
  const fixTargetLabel = (product: FactoryItem, factory: Factory): string =>
    fixTargetSuffix(fixProductTarget(product, factory))

  const asBuiltOutput = (product: FactoryItem): number | null => getAsBuiltOutput(product)

  const asBuiltTooltip = (product: FactoryItem): string => {
    const asBuilt = asBuiltOutput(product) ?? 0
    const gap = formatNumber(Math.abs(product.amount - asBuilt))
    const short = asBuilt < product.amount
    const direction = short ? `${gap}/min short of` : `${gap}/min more than`
    const remedy = short
      ? 'Use Remainder to last or Remainder to new group in the Building Groups below to build the difference, or lower the Qty to match.'
      : 'Remove buildings or lower clocks in the Building Groups below, or raise the Qty to match.'
    return `This product's Building Groups make <b>${formatNumber(asBuilt)}/min</b>, ${direction} the Qty.<br>` +
      'Satisfaction, exports and every other figure in the planner are worked out from the Qty, so none of them show this.<br>' +
      remedy
  }

  // Named apart from a plain Trim when imports are what makes the target smaller.
  const trimLabel = (product: FactoryItem, factory: Factory): string =>
    chainPartners(product, factory).length
      ? 'Trim chain'
      : (isImportShortfallTrim(product, factory) ? 'Trim to import shortfall' : 'Trim') + fixTargetLabel(product, factory)

  // The other lines a press would change when this line sits in a chain that feeds itself.
  const chainPartners = (product: FactoryItem, factory: Factory) => loopChainPartners(factory, product)

  // The chain's figures sit under the button, one per line, rather than on it, which would grow
  // wide enough to push the row's chips off the card: this line's own target first, then the rest.
  const chainCaption = (product: FactoryItem, factory: Factory): string[] => [
    `${getPartDisplayName(product.id)} ${formatNumber(fixProductTarget(product, factory) ?? 0)}`,
    ...chainPartners(product, factory).map(({ line, amount }) => `+ ${getPartDisplayName(line.id)} ${formatNumber(amount)}`),
  ]

  const chainTooltip = (product: FactoryItem, factory: Factory): string => {
    const others = chainPartners(product, factory)
      .map(({ line, amount }) => `<b>${getPartDisplayName(line.id)}</b> to ${formatNumber(amount)}/min`)
      .join(' and ')
    return `${getPartDisplayName(product.id)} and ${chainPartners(product, factory).map(({ line }) => getPartDisplayName(line.id)).join(' and ')} feed each other, ` +
      'so changing one changes what the other needs.<br>' +
      `This sets this line and ${others} in one go, so the whole chain comes out balanced.`
  }

  const autocompletePartItemsGenerator = () => {
    const gameDataParts = getGameData().items.parts
    const data = Object.keys(gameDataParts).map(part => {
      return {
        title: getPartDisplayName(part),
        value: part,
      }
    })
    data.sort((a, b) => a.title.localeCompare(b.title))

    return data
  }

  const autocompletePartItems = autocompletePartItemsGenerator()

  const productPowerConsumed = (product: FactoryItem) => {
    let totalPower = 0

    // Loop all of the building groups and sum the power consumed
    product.buildingGroups.forEach(group => {
      totalPower += group.powerUsage
    })

    return formatMw(totalPower ?? 0)
  }

  // Min/max draw across the groups for variable-power buildings (equal to the average otherwise).
  const productPowerRange = (product: FactoryItem) => {
    let min = 0
    let max = 0

    product.buildingGroups.forEach(group => {
      min += group.powerUsageMin ?? group.powerUsage
      max += group.powerUsageMax ?? group.powerUsage
    })

    return { min, max }
  }

  const productHasVariablePower = (product: FactoryItem) => {
    const range = productPowerRange(product)
    return range.max !== range.min
  }
</script>

<style lang="scss" scoped>
// The selectors row spaces its children with `ga-3`, so the global .sf-chip right margin would
// double the gap after every status chip on it.
.selectors .sf-chip {
  margin: 0;
}

// Box and tick are drawn in CSS on a native checkbox. Vuetify's selection controls point their
// icons at Font Awesome Regular, which this app doesn't ship: the unticked box renders as
// nothing at all. See PlannerFactoryTasks.vue's .task-tick, which this mirrors.
.checklist-tick {
  appearance: none;
  border: 2px solid rgba(255, 255, 255, 0.45);
  border-radius: 3px;
  cursor: pointer;
  display: block;
  height: 18px;
  margin: 0;
  position: relative;
  transition: background-color 0.15s ease, border-color 0.15s ease;
  width: 18px;

  &:checked {
    background-color: var(--sf-success);
    border-color: var(--sf-success);
  }

  &:checked::after {
    border: solid #fff;
    border-width: 0 2px 2px 0;
    content: '';
    height: 10px;
    left: 4px;
    position: absolute;
    top: 0;
    transform: rotate(45deg);
    width: 5px;
  }

  // Desynced: still checked, but the plan's number for this item moved since it was ticked.
  // Amber rather than red — the tick stays applied, this only flags it may be stale. Plain, with
  // no glyph of its own: the row's adjoining "Desynced" chip already carries that meaning, and a
  // second symbol crammed into an 18px box read worse than the empty box does.
  &.desynced:checked {
    background-color: var(--sf-status-warning-border);
    border-color: var(--sf-status-warning-border);

    &::after {
      content: none;
    }
  }
}
.chain-fix-button {
  border-radius: 4px 4px 0 0;
}
// Joined to the bottom of its button as one element: square where they meet, rounded below.
.chain-fix-panel {
  border-radius: 0 0 4px 4px;
  line-height: 1.25;
  padding: 6px 10px 4px;
  text-align: center;
  white-space: nowrap;

  &.satisfy {
    background-color: #2e7d32;
    color: #fff;
  }

  &.trim {
    background-color: #c9b52a;
    color: #000;
  }
}
</style>
