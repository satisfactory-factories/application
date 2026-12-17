<template>
  <div class="d-flex align-center flex-wrap ga-2">
    <h4 class="text-h4 d-flex align-center">
      <span class="stats-heading-icon"><i class="fas fa-power-off section-icon power" /></span>Power Consumption and Generation
    </h4>
    <v-chip
      id="stats-power-summary-generation"
      class="sf-chip generation small no-margin"
      variant="tonal"
    >
      <i class="fas fa-bolt" />
      <i class="fas fa-plus" />
      <span class="ml-1">{{ mw(totalPower.totalPowerProduced) }}</span>
    </v-chip>
    <v-chip
      id="stats-power-summary-consumption"
      class="sf-chip consumption small no-margin"
      variant="tonal"
    >
      <i class="fas fa-bolt" />
      <i class="fas fa-minus" />
      <span class="ml-1">{{ mw(totalPower.totalPowerConsumed) }}</span>
    </v-chip>
    <tooltip :text="hasTarget ? 'Difference vs your power target' : 'Difference vs the plan\'s consumption'">
      <v-chip
        id="stats-power-summary-difference"
        class="sf-chip small no-margin"
        :class="balanceDifference >= 0 ? 'green' : 'red'"
        variant="tonal"
      >
        <i class="fas fa-balance-scale" />
        <span class="ml-1">{{ mw(balanceDifference) }}</span>
        <!-- Toggled via a wrapping span: FontAwesome's SVG replacement detaches the <i>,
             so class flips (and removal of the bare <i>) never reach the rendered icon. -->
        <span v-if="hasTarget" class="ml-2"><i class="fas fa-bullseye" /></span>
        <span v-else class="ml-2"><i class="fas fa-check-square" /></span>
      </v-chip>
    </tooltip>
  </div>
  <v-alert
    id="stats-power-accuracy-note"
    class="mt-2 mb-2"
    density="compact"
    type="info"
    variant="tonal"
  >
    <b>Please note:</b> buildings outside of what this planner supports (e.g. Radar Towers, train stations, lights) also consume power,
    so the numbers below will never 100% match the in-game power metrics for your whole grid.
    They should however be accurate on a per-factory level (verify with a Power Switch) — provided that factory
    only contains production buildings and generators.
  </v-alert>
  <v-row class="mt-1">
    <v-col cols="12" md="8">
      <h2 class="text-h5 font-weight-bold text-no-wrap">
        <i class="fas fa-check-square mr-2 section-icon plan" />Power in Plan
      </h2>
      <v-table class="power-table" density="compact">
        <thead>
          <tr>
            <th scope="col">Type</th>
            <th class="text-right" scope="col">Average</th>
            <th class="text-right" scope="col">Minimum</th>
            <th class="text-right" scope="col">Maximum</th>
          </tr>
        </thead>
        <tbody>
          <tr class="generation-row">
            <td><i class="fas fa-bolt mr-1" /><i class="fas fa-plus mr-2" />Generation</td>
            <td id="stats-power-generation" class="text-right">
              {{ mw(totalPower.totalBasePower) }}
            </td>
            <td id="stats-power-generation-min" class="text-right">
              {{ mw(totalPower.totalBasePowerMin) }}
            </td>
            <td id="stats-power-generation-max" class="text-right">
              {{ mw(totalPower.totalBasePowerMax) }}
            </td>
          </tr>
          <tr v-if="hasBoost" class="boost-row">
            <td>
              <i class="fas fa-bolt mr-1" /><i class="fas fa-arrow-up mr-2" />Circuit boost
              <span class="text-no-wrap">({{ boostBreakdown }})
                <tooltip-info text="Alien Power Augmenters boost the whole grid's generation: +10% each, or +30% when injected with Alien Power Matrixes.<br>Assumes all factories are connected to one big power grid." />
              </span>
            </td>
            <td id="stats-power-boost" class="text-right">
              +{{ mw(totalPower.totalPowerBoost) }}
            </td>
            <td id="stats-power-boost-min" class="text-right">
              +{{ mw(totalPower.totalPowerBoostMin) }}
            </td>
            <td id="stats-power-boost-max" class="text-right">
              +{{ mw(totalPower.totalPowerBoostMax) }}
            </td>
          </tr>
          <tr v-if="hasBoost" class="font-weight-bold">
            <td><i class="fas fa-bolt mr-1" /><i class="fas fa-equals mr-2" />Total generation</td>
            <td id="stats-power-total-generation" class="text-right">
              {{ mw(totalPower.totalPowerProduced) }}
            </td>
            <td id="stats-power-total-generation-min" class="text-right">
              {{ mw(totalPower.totalPowerProducedMin) }}
            </td>
            <td id="stats-power-total-generation-max" class="text-right">
              {{ mw(totalPower.totalPowerProducedMax) }}
            </td>
          </tr>
          <tr class="consumption-row">
            <td><i class="fas fa-bolt mr-1" /><i class="fas fa-minus mr-2" />Consumption</td>
            <td id="stats-power-consumption" class="text-right">
              {{ mw(totalPower.totalPowerConsumed) }}
            </td>
            <td id="stats-power-consumption-min" class="text-right">
              {{ mw(totalPower.totalPowerConsumedMin) }}
            </td>
            <td id="stats-power-consumption-max" class="text-right max-consumption">
              {{ mw(totalPower.totalPowerConsumedMax) }}
            </td>
          </tr>
          <tr class="font-weight-bold">
            <td><i class="fas fa-balance-scale mr-2" />Difference<span v-if="hasVariance">&nbsp;*</span></td>
            <td
              id="stats-power-difference"
              class="text-right"
              :class="{
                'text-green': totalPower.totalPowerDifference > 0,
                'text-red': totalPower.totalPowerDifference < 0,
              }"
            >
              {{ mw(totalPower.totalPowerDifference) }}
            </td>
            <td class="text-right text-medium-emphasis">—</td>
            <td class="text-right text-medium-emphasis">—</td>
          </tr>
        </tbody>
      </v-table>
      <p v-if="hasVariance" id="stats-power-advisory" class="text-body-2 text-medium-emphasis mt-2">
        * The difference takes the averages.
        <template v-if="hasVariableConsumption">
          You should use Power Storage (batteries) to ensure you have coverage up to the
          <span class="max-consumption">maximum consumption</span> ({{ mw(totalPower.totalPowerConsumedMax) }}),
          rather than generating for the peak.
        </template>
        <template v-else>
          Variable generators (e.g. Geothermal) swing between the minimum and maximum —
          use Power Storage (batteries) to smooth out the dips.
        </template>
      </p>
    </v-col>
    <v-col cols="12" md="4">
      <h2 class="text-h5 font-weight-bold text-no-wrap">
        <i class="fas fa-bullseye mr-2 section-icon target" />Power Target
      </h2>
      <div class="d-flex align-center">
        <v-chip class="sf-chip input no-margin" variant="tonal">
          <tooltip text="Power target">
            <i class="fas fa-bolt ml-3" />
          </tooltip>
          <v-number-input
            id="stats-power-target"
            v-model="powerTarget"
            class="inline-inputs ml-2"
            control-variant="stacked"
            density="compact"
            hide-details
            hide-spin-buttons
            :min="0"
            width="140px"
          />
          <span class="mx-2">MW</span>
        </v-chip>
        <!-- height matches the sf-chip input beside it (32px chip + its forced 20px padding) -->
        <v-btn
          id="stats-power-target-clear"
          class="ml-2"
          color="primary"
          :disabled="!hasTarget"
          height="42"
          variant="outlined"
          @click="powerTarget = 0"
        >Clear
        </v-btn>
        <tooltip-info text="When the target is cleared, the balance chips show the difference vs the plan's consumption instead of your target." />
      </div>
      <p class="text-body-2 text-medium-emphasis mt-3">
        Since not every power consumer can be represented in the plan (e.g. Trains, Lights etc), you can set your own generation
        target for the grid and see the difference versus the plan's production.
      </p>
      <v-table v-if="powerTarget > 0" class="power-table target-table mt-2" density="compact">
        <tbody>
          <tr>
            <td><i class="fas fa-bolt mr-1" /><i class="fas fa-equals mr-2" />Total generation</td>
            <td id="stats-power-target-generation" class="text-right">
              {{ mw(totalPower.totalPowerProduced) }}
            </td>
          </tr>
          <tr>
            <td><i class="fas fa-bullseye mr-2" />Target</td>
            <td class="text-right">{{ mw(powerTarget) }}</td>
          </tr>
          <tr class="font-weight-bold">
            <td><i class="fas fa-balance-scale mr-2" />Difference vs target</td>
            <td
              id="stats-power-target-difference"
              class="text-right"
              :class="{
                'text-green': targetDifference >= 0,
                'text-red': targetDifference < 0,
              }"
            >
              {{ mw(targetDifference) }}
            </td>
          </tr>
        </tbody>
      </v-table>
    </v-col>
  </v-row>

  <!-- Ghost factories: in the plan, left out of every figure above. Their own section so a player
       can still capacity plan for them: what they would draw, and what the grid looks like if they
       were all built. -->
  <template v-if="ghostPower.ghosts.length">
    <h2 id="stats-power-ghosts-heading" class="text-h5 font-weight-bold text-no-wrap mt-4 d-flex align-center">
      <i class="fas fa-ghost mr-2 section-icon ghost" />Ghost factories
      <tooltip-info class="ml-2" text="Planned, not built yet. Their power is not counted in the figures above. This is what they would add, and what the grid would look like if every one of them were built." />
    </h2>
    <v-row class="mt-1">
      <v-col cols="12" md="8">
        <v-table id="stats-power-ghosts" class="power-table ghost-table" density="compact">
          <thead>
            <tr>
              <th scope="col">Factory</th>
              <th class="text-right" scope="col">Generated</th>
              <th class="text-right" scope="col">Consumed</th>
              <th class="text-right" scope="col">Difference</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="entry in ghostPower.ghosts"
              :key="entry.factory.id"
              class="hover"
              @click="navigateToFactory(entry.factory.id)"
            >
              <td>
                <div class="d-flex align-center ga-2">
                  <factory-icon-display :icon="entry.factory.icon" size="20" />
                  <span>{{ entry.factory.name }}</span>
                  <i class="fas fa-ghost ghost-glyph" />
                </div>
              </td>
              <td class="text-right">{{ entry.produced > 0 ? mw(entry.produced) : '—' }}</td>
              <td class="text-right">{{ entry.consumed > 0 ? mw(entry.consumed) : '—' }}</td>
              <td
                class="text-right"
                :class="{ 'text-green': entry.difference > 0, 'text-red': entry.difference < 0 }"
              >
                {{ mw(entry.difference) }}
              </td>
            </tr>
          </tbody>
        </v-table>
      </v-col>
      <v-col cols="12" md="4">
        <v-table id="stats-power-if-built" class="power-table target-table ghost-table" density="compact">
          <thead>
            <tr>
              <th colspan="2" scope="col">If every ghost were built</th>
            </tr>
          </thead>
          <tbody>
            <tr class="generation-row">
              <td><i class="fas fa-bolt mr-1" /><i class="fas fa-equals mr-2" />Total generation</td>
              <td id="stats-power-if-built-generation" class="text-right">{{ mw(ghostPower.ifBuilt.produced) }}</td>
            </tr>
            <tr class="consumption-row">
              <td><i class="fas fa-bolt mr-1" /><i class="fas fa-minus mr-2" />Consumption</td>
              <td id="stats-power-if-built-consumption" class="text-right">{{ mw(ghostPower.ifBuilt.consumed) }}</td>
            </tr>
            <tr class="font-weight-bold">
              <td><i class="fas fa-balance-scale mr-2" />Difference</td>
              <td
                id="stats-power-if-built-difference"
                class="text-right"
                :class="{
                  'text-green': ghostPower.ifBuilt.difference > 0,
                  'text-red': ghostPower.ifBuilt.difference < 0,
                }"
              >{{ mw(ghostPower.ifBuilt.difference) }}</td>
            </tr>
            <tr v-if="hasTarget" class="font-weight-bold">
              <td><i class="fas fa-bullseye mr-2" />Difference vs target</td>
              <td
                id="stats-power-if-built-target-difference"
                class="text-right"
                :class="{
                  'text-green': ifBuiltTargetDifference >= 0,
                  'text-red': ifBuiltTargetDifference < 0,
                }"
              >{{ mw(ifBuiltTargetDifference) }}</td>
            </tr>
          </tbody>
        </v-table>
      </v-col>
    </v-row>
  </template>

  <!-- Per factory. Collapsed by default: the plan-level figures above are what most people come
       for, and forty rows under them would bury those. Deliberately simpler than the tables above
       — no min/max columns, since the point here is which factory is costing what. -->
  <div class="d-flex align-center mt-4">
    <h2 class="text-h5 font-weight-bold text-no-wrap">
      <i class="fas fa-industry mr-2" />Power by factory
    </h2>
    <v-btn
      class="ml-auto"
      color="primary"
      :prepend-icon="factoriesHidden ? 'fas fa-eye' : 'fas fa-eye-slash'"
      size="small"
      :variant="factoriesHidden ? 'outlined' : 'flat'"
      @click="factoriesHidden = !factoriesHidden"
    >{{ factoriesHidden ? 'Show' : 'Hide' }}</v-btn>
  </div>
  <v-table
    v-if="!factoriesHidden && factoryPower.length > 0"
    id="stats-power-by-factory"
    class="power-table mt-2"
    density="compact"
  >
    <thead>
      <tr>
        <th scope="col">Factory</th>
        <th class="text-right" scope="col">Generated</th>
        <th class="text-right" scope="col">Consumed</th>
        <th class="text-right" scope="col">Difference</th>
      </tr>
    </thead>
    <tbody>
      <tr
        v-for="entry in factoryPower"
        :key="entry.factory.id"
        class="hover"
        @click="navigateToFactory(entry.factory.id)"
      >
        <td>
          <div class="d-flex align-center ga-2">
            <factory-icon-display :icon="entry.factory.icon" size="20" />
            <span>{{ entry.factory.name }}</span>
          </div>
        </td>
        <td class="text-right">{{ entry.produced > 0 ? mw(entry.produced) : '—' }}</td>
        <td class="text-right">{{ entry.consumed > 0 ? mw(entry.consumed) : '—' }}</td>
        <td
          class="text-right"
          :class="{ 'text-green': entry.difference > 0, 'text-red': entry.difference < 0 }"
        >
          {{ mw(entry.difference) }}
        </td>
      </tr>
    </tbody>
    <tfoot>
      <tr id="stats-power-by-factory-total" class="font-weight-bold total-row">
        <td>Total</td>
        <td class="text-right">{{ mw(totalPower.totalPowerProduced) }}</td>
        <td class="text-right">{{ mw(totalPower.totalPowerConsumed) }}</td>
        <td
          class="text-right"
          :class="{
            'text-green': totalPower.totalPowerDifference > 0,
            'text-red': totalPower.totalPowerDifference < 0,
          }"
        >{{ mw(totalPower.totalPowerDifference) }}</td>
      </tr>
    </tfoot>
  </v-table>
</template>

<script setup lang="ts">
  import {
    Factory,
  } from '@/interfaces/planner/FactoryInterface'
  import { calculateFactoryPower, calculateGhostPower, calculateTotalPower } from '@/utils/statistics'
  import { countedFactories } from '@/utils/factory-management/ghost'
  import { formatMw, formatNumber } from '@/utils/numberFormatter'
  import { usePowerTarget } from '@/composables/usePowerTarget'
  import FactoryIconDisplay from '@/components/planner/FactoryIconDisplay.vue'

  const props = defineProps<{
    factories: Factory[];
  }>()

  // Every figure in the plan tables counts only built factories. The ghosts get their own section.
  const counted = computed(() => countedFactories(props.factories))
  const totalPower = computed(() => calculateTotalPower(counted.value))
  const ghostPower = computed(() => calculateGhostPower(props.factories))

  // Biggest net drain first: the factory to look at is the one costing the most, and a plan
  // ordered by display order buries it wherever the user happened to put it.
  const factoryPower = computed(() => calculateFactoryPower(counted.value))

  // Its own key, not the section's: someone who wants the plan totals open still does not
  // necessarily want forty factory rows under them.
  const factoriesHidden = ref<boolean>(localStorage.getItem('statisticsPowerByFactoryHidden') !== 'false')
  watch(factoriesHidden, value => {
    localStorage.setItem('statisticsPowerByFactoryHidden', value.toString())
  })

  const navigateToFactory = inject('navigateToFactory') as (id: string | number) => void

  const { powerTarget, hasTarget } = usePowerTarget()
  const targetDifference = computed(() => totalPower.value.totalPowerProduced - powerTarget.value)
  const ifBuiltTargetDifference = computed(() => ghostPower.value.ifBuilt.produced - powerTarget.value)

  // The balance chip compares against the target when one is set, otherwise
  // against the plan's own consumption — the trailing icon says which.
  const balanceDifference = computed(() =>
    hasTarget.value ? targetDifference.value : totalPower.value.totalPowerDifference,
  )

  // The game's power screens always show MW, so the table matches them exactly.
  const mw = formatMw

  const hasBoost = computed(() => totalPower.value.totalPowerBoost > 0)
  const hasVariableConsumption = computed(() => totalPower.value.totalPowerConsumedMax > totalPower.value.totalPowerConsumed)
  const hasVariance = computed(() =>
    hasVariableConsumption.value ||
    totalPower.value.totalBasePowerMax > totalPower.value.totalBasePower,
  )

  // Each augmenter contributes its own rate, so "2 at 30%, 1 at 10%" reads far better
  // than the technically-correct-but-weird summed percentage.
  const boostBreakdown = computed(() => {
    const segments: string[] = []
    if (totalPower.value.totalBoostFueled > 0) {
      segments.push(`${formatNumber(totalPower.value.totalBoostFueled)} at 30%`)
    }
    if (totalPower.value.totalBoostUnfueled > 0) {
      segments.push(`${formatNumber(totalPower.value.totalBoostUnfueled)} at 10%`)
    }

    // Should never occur: the counts backfill on any recalculation, so their absence
    // means the plan somehow hasn't been recalculated since they were introduced.
    if (segments.length === 0) {
      return 'PLEASE RECALCULATE'
    }

    return segments.join(', ')
  })
</script>

<style scoped lang="scss">
  // Section heading icons — a splash of colour per heading so the section list reads at a
  // glance instead of as one long run of white icons. Reuses tokens already meaningful
  // elsewhere on this page rather than inventing new ones.
  .section-icon {
    &.power { color: var(--sf-yellow); }
    &.plan { color: var(--sf-success); }
    &.target { color: var(--sf-light-blue); }
    &.ghost { color: var(--sf-ghost); }
  }

  .ghost-glyph {
    color: var(--sf-ghost);
  }

  // Dashed like every other place a ghost is drawn.
  .ghost-table {
    border: 1px dashed var(--sf-ghost-border);
    border-radius: 4px;
  }

  // Pin the note to the shared opaque muted blue (mutedBlue in colors.ts) instead
  // of Vuetify's translucent tonal underlay, so it and the sidebar summary's
  // expand button are literally the same colour regardless of backdrop.
  #stats-power-accuracy-note {
    background-color: var(--sf-muted-blue);

    :deep(.v-alert__underlay) {
      display: none;
    }
  }

  .power-table {
    width: 100%;
    background: transparent;

    td:first-child {
      width: 40%;
    }

    td:not(:first-child) {
      white-space: nowrap;
    }

    &.target-table td:first-child {
      width: auto;
      white-space: nowrap;
    }
  }

  // Semantic power colours — defined once in src/utils/colors.ts, published as --sf-*.
  .boost-row td {
    color: var(--sf-circuit-boost);
  }

  .generation-row td {
    color: var(--sf-power-generation);
  }

  .consumption-row td {
    color: var(--sf-power-consumption);

    // Must out-rank the row-wide colour above.
    &.max-consumption {
      color: var(--sf-peak-consumption);
    }
  }

  .max-consumption {
    color: var(--sf-peak-consumption);
  }
</style>
