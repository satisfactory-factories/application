import vuetify from '@/plugins/vuetify'
import { reactive } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { mount, VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Product from './Product.vue'
import PowerProducer from './PowerProducer.vue'
import { calculateFactories, calculateFactory, CalculationModes, newFactory } from '@/utils/factory-management/factory'
import { addProductToFactory } from '@/utils/factory-management/products'
import {
  BuildingGroup,
  Factory,
  FactoryItem,
  FactoryPowerChangeType,
  FactoryPowerProducer,
} from '@/interfaces/planner/FactoryInterface'
import { fetchGameData } from '@/utils/gameDataService'
import { addPowerProducerToFactory } from '@/utils/factory-management/power'
import { formatMw } from '@/utils/numberFormatter'
import eventBus from '@/utils/eventBus'
import { VSelect } from 'vuetify/components'

const gameData = await fetchGameData()

const mountProduct = (factory: Factory) => {
  return mountComponent(factory, Product)
}

const mountPowerProducer = (factory: Factory) => {
  return mountComponent(factory, PowerProducer)
}

const mountComponent = (factory: Factory, component: any) => {
  return mount(component, {
    propsData: {
      factory,
    },
    global: {
      plugins: [vuetify],
      provide: {
        updateFactory: (factory: any, modes: CalculationModes) => {
          calculateFactory(factory, [factory], gameData, modes)
        },
        updateOrder: () => {
          return 'foo'
        },
      },
    },
  })
}

// The debounces under test are stepped through rather than slept on: each
// advanceTimersByTimeAsync call stands in for a real wait of that length.
beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('Component: BuildingGroups', () => {
  let factory: Factory
  let subject: VueWrapper<{ factory: Factory }>
  let buildingGroup: BuildingGroup
  let addGroupButton: any
  let buildingGroupCount: any
  let buildingGroupClock: any
  let buildingGroupPowerUsed: any
  let effectiveBuildings: any
  let buildingsRemaining: any
  let itemBuildingCount: any
  let toggleSyncButton: any

  beforeEach(() => {
    setActivePinia(createPinia())
    factory = newFactory('Testing building groups')
  })

  describe('initial state', () => {
    let product: FactoryItem

    beforeEach(() => {
      addProductToFactory(factory, {
        id: 'IronIngot',
        amount: 30, // 1 building
        recipe: 'IngotIron',
      })
      product = factory.products[0]
      product.buildingGroupsTrayOpen = true // This is needed otherwise nothing renders
      buildingGroup = product.buildingGroups[0]
      calculateFactories([factory], gameData)
      subject = mountProduct(factory)

      buildingGroupCount = subject.find(`[id="${factory.id}-${buildingGroup.id}-building-count"]`)
      buildingGroupClock = subject.find(`[id="${factory.id}-${buildingGroup.id}-clock"]`)
      itemBuildingCount = subject.find(`[id="${factory.id}-${product.id}-building-count"]`)
    })

    it('groups should be correct when a product has been freshly added', async () => {
      // Building group check
      expect(product.buildingGroups).toHaveLength(1)
      expect(buildingGroup.buildingCount).toBe(1)
      expect(buildingGroupCount.attributes('value')).toBe('1')
      expect(buildingGroup.overclockPercent).toBe(100)
      expect(buildingGroupClock.attributes('value')).toBe('100')

      // Product check
      expect(product.buildingRequirements.amount).toBe(1)
      expect(itemBuildingCount.attributes('value')).toBe('1')
      expect(product.requirements.OreIron.amount).toBe(30)
    })
  })

  describe('product', () => {
    let product: FactoryItem

    beforeEach(() => {
      addProductToFactory(factory, {
        id: 'IronIngot',
        amount: 30, // 1 building
        recipe: 'IngotIron',
      })
      product = factory.products[0]
      product.buildingGroupsTrayOpen = true // This is needed otherwise nothing renders
      buildingGroup = product.buildingGroups[0]

      // This also adds the first building group
      calculateFactories([factory], gameData)
      subject = mountProduct(factory)

      addGroupButton = subject.find(`[id="${factory.id}-add-building-group"]`)
      buildingGroupCount = subject.find(`[id="${factory.id}-${buildingGroup.id}-building-count"]`)
      buildingGroupClock = subject.find(`[id="${factory.id}-${buildingGroup.id}-clock"]`)
      buildingGroupPowerUsed = subject.find(`[id="${factory.id}-${buildingGroup.id}-group-power"]`)
      effectiveBuildings = subject.find(`[id="${factory.id}-${product.id}-effective-buildings"]`)
      buildingsRemaining = subject.find(`[id="${factory.id}-${product.id}-remaining-buildings"]`)
      itemBuildingCount = subject.find(`[id="${factory.id}-${product.id}-building-count"]`)
      toggleSyncButton = subject.find(`[id="${factory.id}-${product.id}-toggle-sync"]`)
    })

    describe('adding 2nd group', () => {
      let newBuildingGroup: BuildingGroup
      let oreIronAmount: any
      let ironIngotAmount: any

      beforeEach(async () => {
        // Adds a new group
        await addGroupButton.trigger('click')

        // Get the ID of the new building group
        newBuildingGroup = product.buildingGroups[1]

        oreIronAmount = subject.find(`[id="${factory.id}-${buildingGroup.id}-parts-OreIron-amount"]`)
        ironIngotAmount = subject.find(`[id="${factory.id}-${buildingGroup.id}-parts-IronIngot-amount"]`)
      })

      it('should add a new building group of 1 building', async () => {
        const count = subject.find(`[id="${factory.id}-${newBuildingGroup.id}-building-count"]`)
        expect(count.attributes('value')).toBe('1')
      })

      it('should add a 2nd group with 1-building metrics', async () => {
        oreIronAmount = subject.find(`[id="${factory.id}-${newBuildingGroup.id}-parts-OreIron-amount"]`)
        ironIngotAmount = subject.find(`[id="${factory.id}-${newBuildingGroup.id}-parts-IronIngot-amount"]`)
        // 30/min per building at 1 building
        expect(oreIronAmount.attributes('value')).toBe('30')
        expect(ironIngotAmount.attributes('value')).toBe('30')
      })

      it('should add a new group with 100% clock', async () => {
        const newBuildingGroupClock = subject.find(`[id="${factory.id}-${newBuildingGroup.id}-clock"]`)
        expect(newBuildingGroupClock.attributes('value')).toBe('100')
      })

      it('should not display power production for products', () => {
        const newBuildingGroupPower = subject.find(`[id="${factory.id}-${newBuildingGroup.id}-power"]`)
        expect(newBuildingGroupPower.exists()).toBe(false)
      })
    })

    describe('editing groups', () => {
      it('should correctly update the building group when building count has changed', async () => {
        await buildingGroupCount.setValue('2')
        await vi.advanceTimersByTimeAsync(500) // Debounced recalc

        expect(buildingGroup.buildingCount).toBe(2)
        expect(buildingGroup.overclockPercent).toBe(100)
        expect(buildingGroup.parts.OreIron).toBe(60)
        expect(buildingGroup.parts.IronIngot).toBe(60)
      })

      it('should update the product building count when there is a singular group', async () => {
        await buildingGroupCount.setValue('2')
        await vi.advanceTimersByTimeAsync(500) // Debounced recalc

        expect(product.buildingRequirements.amount).toBe(2)
      })

      it('should NOT update the product building count when there are multiple groups', async () => {
        // Add a new group
        await addGroupButton.trigger('click')
        const newBuildingGroup = product.buildingGroups[1]

        const newBuildingGroupCount = subject.find(`[id="${factory.id}-${newBuildingGroup.id}-building-count"]`)
        await newBuildingGroupCount.setValue('3')
        await vi.advanceTimersByTimeAsync(500) // Debounced recalc

        expect(product.buildingRequirements.amount).toBe(1) // Originally 1
      })

      it('should the clock be changed, the parts should update', async () => {
        const oreIronAmount = subject.find(`[id="${factory.id}-${buildingGroup.id}-parts-OreIron-amount"]`)
        const ironIngotAmount = subject.find(`[id="${factory.id}-${buildingGroup.id}-parts-IronIngot-amount"]`)

        await buildingGroupClock.setValue('200')
        await vi.advanceTimersByTimeAsync(500) // Debounced recalc
        // We have baked in a debounce delay of 250ms, so make the test wait
        await vi.advanceTimersByTimeAsync(1000)
        expect(buildingGroup.overclockPercent).toBe(200)
        expect(buildingGroup.parts.OreIron).toBe(60)
        expect(oreIronAmount.attributes('value')).toBe('60')
        expect(buildingGroup.parts.IronIngot).toBe(60)
        expect(ironIngotAmount.attributes('value')).toBe('60')

        await buildingGroupClock.setValue('133.3333')
        await vi.advanceTimersByTimeAsync(1000) // Debounce
        expect(buildingGroup.overclockPercent).toBe(133.3333)
        expect(buildingGroup.parts.OreIron).toBe(40)
        expect(buildingGroup.parts.IronIngot).toBe(40)

        await buildingGroupClock.setValue('50')
        await vi.advanceTimersByTimeAsync(1000) // Debounce
        expect(buildingGroup.buildingCount).toBe(1)
        expect(buildingGroup.overclockPercent).toBe(50)
        expect(buildingGroup.parts.OreIron).toBe(15)
        expect(buildingGroup.parts.IronIngot).toBe(15)
      })

      it('should the clock be changed, the building number should not change but update effective buildings correctly', async () => {
        await buildingGroupClock.setValue('200')
        await vi.advanceTimersByTimeAsync(500) // Debounced recalc
        // We have baked in a debounce delay of 250ms, so make the test wait
        await vi.advanceTimersByTimeAsync(1000)
        expect(buildingGroup.overclockPercent).toBe(200)
        expect(buildingGroup.buildingCount).toBe(1)
        expect(effectiveBuildings.text()).toBe('2.00')

        await buildingGroupClock.setValue('250')
        await vi.advanceTimersByTimeAsync(500) // Debounced recalc
        // We have baked in a debounce delay of 250ms, so make the test wait
        await vi.advanceTimersByTimeAsync(1000)
        expect(buildingGroup.overclockPercent).toBe(250)
        expect(buildingGroup.buildingCount).toBe(1)
      })

      it('should the clock be changed, the product buildings should also be updated', async () => {
        await buildingGroupCount.setValue('1')
        await vi.advanceTimersByTimeAsync(500) // Debounced recalc
        await buildingGroupClock.setValue('200')
        await vi.advanceTimersByTimeAsync(500) // Debounced recalc
        // We have baked in a debounce delay of 250ms, so make the test wait
        await vi.advanceTimersByTimeAsync(1000)
        expect(itemBuildingCount.element.value).toBe('2')

        await buildingGroupClock.setValue('250')
        await vi.advanceTimersByTimeAsync(500) // Debounced recalc
        // We have baked in a debounce delay of 250ms, so make the test wait
        await vi.advanceTimersByTimeAsync(1000)
        expect(itemBuildingCount.element.value).toBe('2.5')
      })

      it('OC @ 100% should reset the clock and resync the item quantity', async () => {
        // Regression: resetClocks used to mutate the groups without calling updateFactory,
        // so with Sync enabled the item's own Qty/min stayed stale at whatever the last
        // manual clock left it (see the OC @ 100% button, resetClocks in BuildingGroups.vue).
        await buildingGroupClock.setValue('200')
        await vi.advanceTimersByTimeAsync(1000) // Debounce
        expect(product.amount).toBe(60)

        await buildingGroupClock.setValue('50')
        await vi.advanceTimersByTimeAsync(1000) // Debounce
        expect(product.amount).toBe(15)

        const ocButton = subject.findAll('button').find(b => b.text().includes('OC @ 100%'))
        await ocButton!.trigger('click')
        await vi.advanceTimersByTimeAsync(500)

        expect(buildingGroup.overclockPercent).toBe(100)
        expect(product.amount).toBe(30)
      })

      it('should the clock be changed, the group\'s power should update', async () => {
        // Product originally starts off at 30 iron ingots.

        // At 100%, we should be using 4MW
        expect(buildingGroupPowerUsed.text()).toBe('4\u00A0MW')

        await buildingGroupClock.setValue('200')
        await vi.advanceTimersByTimeAsync(500) // Debounced recalc
        // We have baked in a debounce delay of 250ms, so make the test wait
        await vi.advanceTimersByTimeAsync(1000)
        expect(buildingGroupPowerUsed.text()).toBe('10\u00A0MW') // Remember Power is not a linear calculation.
      })

      it('should the clock be changed, the group\'s underchips should be correct', async () => {
        // Product originally starts off at 30 iron ingots.
        const chipOreIron = subject.find(`[id="${factory.id}-${buildingGroup.id}-underchip-OreIron"]`)
        const chipIronIngot = subject.find(`[id="${factory.id}-${buildingGroup.id}-underchip-IronIngot"]`)

        // At 100%, we should be using 30/30
        expect(chipOreIron.text()).toBe('30 / building')
        expect(chipIronIngot.text()).toBe('30 / building')

        await buildingGroupClock.setValue('200')
        await vi.advanceTimersByTimeAsync(500) // Debounced recalc
        // We have baked in a debounce delay of 250ms, so make the test wait
        await vi.advanceTimersByTimeAsync(1000)

        expect(chipOreIron.text()).toBe('60 / building')
        expect(chipIronIngot.text()).toBe('60 / building')

        await buildingGroupClock.setValue('55')
        await vi.advanceTimersByTimeAsync(1000) // Debounce

        expect(chipOreIron.text()).toBe('16.5 / building')
        expect(chipIronIngot.text()).toBe('16.5 / building')

        // TODO: Resolve rounding issue
        // await clock.setValue('133.3333')
        // await vi.advanceTimersByTimeAsync(1000) // Debounce
        //
        // expect(chipOreIron.text()).toBe('39.999 / building')
        // expect(chipIronIngot.text()).toBe('39.999 / building')
      })

      it('should the building count be changed, the group\'s underchips should be correct', async () => {
        // Product originally starts off at 30 iron ingots.
        const chipOreIron = subject.find(`[id="${factory.id}-${buildingGroup.id}-underchip-OreIron"]`)
        const chipIronIngot = subject.find(`[id="${factory.id}-${buildingGroup.id}-underchip-IronIngot"]`)

        // At 1 building @100%, we should be using 30/30
        expect(chipOreIron.text()).toBe('30 / building')
        expect(chipIronIngot.text()).toBe('30 / building')

        await buildingGroupCount.setValue('10')
        await vi.advanceTimersByTimeAsync(500) // Debounced recalc
        // We have baked in a debounce delay of 250ms, so make the test wait
        await vi.advanceTimersByTimeAsync(1000)

        // The per building counts stay the same as the overclock is 100%
        expect(chipOreIron.text()).toBe('30 / building')
        expect(chipIronIngot.text()).toBe('30 / building')
      })

      /**
       * None of this row recalculates the factory, so these handlers are the only thing that
       * announces the change. `factoryEdited` is intent, and a rebase carries over only the
       * factories the user is recorded as having touched.
       */
      describe('sync intent', () => {
        const edited = () => expect(eventBus.emit).toHaveBeenCalledWith('factoryEdited', factory)

        beforeEach(() => {
          vi.spyOn(eventBus, 'emit').mockClear()
        })

        it('records adding a group', async () => {
          await addGroupButton.trigger('click')

          edited()
        })

        it('records the sync toggle', async () => {
          await toggleSyncButton.trigger('click')

          expect(product.buildingGroupItemSync).toBe(false)
          edited()
        })

        // Both buttons below are disabled until the groups are off 100% / uneven, and the
        // mounted props are a plain object, so arrange first and remount to get that state.
        it('records resetting the clocks', async () => {
          buildingGroup.overclockPercent = 250
          subject = mountProduct(factory)
          vi.mocked(eventBus.emit).mockClear()

          await subject.find(`[id="${factory.id}-${product.id}-reset-clocks"]`).trigger('click')

          expect(buildingGroup.overclockPercent).toBe(100)
          edited()
        })

        it('asks before spreading, then makes every group identical', async () => {
          product.amount = 210 // 7 buildings
          calculateFactories([factory], gameData)
          await addGroupButton.trigger('click')
          product.buildingGroups[0].buildingCount = 6
          product.buildingGroups[1].buildingCount = 1
          subject = mountProduct(factory)
          vi.mocked(eventBus.emit).mockClear()

          await subject.find(`[id="${factory.id}-${product.id}-spread"]`).trigger('click')
          await subject.vm.$nextTick()

          // Nothing changes until the dialog is confirmed.
          expect(product.buildingGroups.map(g => g.buildingCount)).toEqual([6, 1])
          expect(document.body.querySelector(`[id="${factory.id}-${product.id}-spread-count"]`)?.textContent).toContain('2')
          // The preview is the group as it will be: no delete button.
          expect(document.body.querySelector(`[id="${factory.id}--1-building-group"]`)).not.toBeNull()
          expect(document.body.querySelector(`[id="${factory.id}--1-delete"]`)).toBeNull()

          document.body.querySelector<HTMLElement>(`[id="${factory.id}-${product.id}-spread-apply"]`)!.click()
          await subject.vm.$nextTick()

          expect(product.buildingGroups.map(g => g.buildingCount)).toEqual([4, 4])
          expect(product.buildingGroups.map(g => g.overclockPercent)).toEqual([87.5, 87.5])
          edited()
        })

        it('leaves the groups alone when the spread is cancelled', async () => {
          product.amount = 210
          calculateFactories([factory], gameData)
          await addGroupButton.trigger('click')
          product.buildingGroups[0].buildingCount = 6
          product.buildingGroups[1].buildingCount = 1
          subject = mountProduct(factory)

          await subject.find(`[id="${factory.id}-${product.id}-spread"]`).trigger('click')
          await subject.vm.$nextTick()
          document.body.querySelector<HTMLElement>(`[id="${factory.id}-${product.id}-spread-cancel"]`)!.click()
          await subject.vm.$nextTick()

          expect(product.buildingGroups.map(g => g.buildingCount)).toEqual([6, 1])
        })

        it('records an even rebalance', async () => {
          await addGroupButton.trigger('click')
          product.buildingGroups[1].buildingCount = 7
          subject = mountProduct(factory)
          vi.mocked(eventBus.emit).mockClear()

          await subject.find(`[id="${factory.id}-${product.id}-evenly-balance"]`).trigger('click')

          edited()
        })

        // The list is rewritten underneath us, exactly as a collaborator's op does it.
        // Claiming that as intent would pin this client's copy over the peer's edits.
        it('claims nothing when the groups are rewritten from outside', async () => {
          const live = reactive(factory)
          subject = mountProduct(live)
          vi.mocked(eventBus.emit).mockClear()

          live.products[0].buildingGroups = [{ ...buildingGroup, buildingCount: 9 }]
          await subject.vm.$nextTick()

          expect(eventBus.emit).not.toHaveBeenCalledWith('factoryEdited', live)
        })
      })

      describe('group<->product sync', () => {
        beforeEach(() => {
          product.buildingGroupItemSync = true
        })

        it('should be enabled by default', () => {
          expect(product.buildingGroupItemSync).toBe(true)
          expect(toggleSyncButton.text()).toBe('Enabled')
        })

        describe('enabled', () => {
          it('should keep sync disabled when reduced to a single group', async () => {
          // Add a new group
            await addGroupButton.trigger('click')
            const deleteButton = subject.find(`[id="${factory.id}-${buildingGroup.id}-delete"]`)
            await deleteButton.trigger('click')

            // Deleting groups keeps sync disabled to preserve intentional imbalances (BG-C-D-12)
            expect(product.buildingGroupItemSync).toBe(false)
            expect(toggleSyncButton.text()).toBe('Disabled')
          })

          it('should sync be enabled, and a singular group, when product is edited group should be kept in sync', async () => {
            await itemBuildingCount.setValue('2')
            await vi.advanceTimersByTimeAsync(500) // Debounced recalc

            expect(product.buildingRequirements.amount).toBe(2)
            expect(product.buildingGroups[0].buildingCount).toBe(2)
            expect(buildingGroupCount.attributes('value')).toBe('2')
          })

          it('should sync be enabled, and a singular group, when building group is edited product should be kept in sync', async () => {
            await buildingGroupCount.setValue('2')
            await vi.advanceTimersByTimeAsync(500) // Debounced recalc

            expect((itemBuildingCount.element as HTMLInputElement).value).toBe('2')
            expect(product.buildingRequirements.amount).toBe(2)
          })

          it('should update the product when enabled and the building count is changed (single group)', async () => {
            const count = subject.find(`[id="${factory.id}-${buildingGroup.id}-building-count"]`)
            await count.setValue('2')
            await vi.advanceTimersByTimeAsync(500) // Debounced recalc

            expect(buildingGroupCount.attributes('value')).toBe('2')
          })

          it('should update the product when enabled and the building count is changed (multi-group)', async () => {
            // Add another group
            await addGroupButton.trigger('click')

            // Re-enable the sync as it's disabled when a new group is added
            await subject.find(`[id="${factory.id}-${product.id}-toggle-sync"]`).trigger('click')

            // Set new group's building counts to 10
            const newGroupCount = subject.find(`[id="${factory.id}-${product.buildingGroups[1].id}-building-count"]`)
            await newGroupCount.setValue('10')
            await vi.advanceTimersByTimeAsync(500) // Debounced recalc
            expect(product.buildingGroups[1].buildingCount).toBe(10)

            // Set original building count to 2, totalling to 12
            const count = subject.find(`[id="${factory.id}-${buildingGroup.id}-building-count"]`)
            await count.setValue('2')
            await vi.advanceTimersByTimeAsync(500) // Debounced recalc

            const itemBuildingCount = subject.find(`[id="${factory.id}-${product.id}-building-count"]`)
            expect(itemBuildingCount.attributes('value')).toBe('12')
            expect(product.buildingRequirements.amount).toBe(12)
          })

          it('should update the product requirements properly when a building group is synced', async () => {
            // This tests for a weird condition where if you update the building count, it lags behind by one change
            await buildingGroupCount.setValue('2')
            await vi.advanceTimersByTimeAsync(500) // Debounced recalc

            expect(product.buildingRequirements.amount).toBe(2)
            expect(product.requirements.OreIron.amount).toBe(60)

            await buildingGroupCount.setValue('10')
            await vi.advanceTimersByTimeAsync(500) // Debounced recalc
            expect(product.buildingRequirements.amount).toBe(10)
            expect(product.requirements.OreIron.amount).toBe(300)
          })

          it('should update the effective buildings correctly when a building group is synced', async () => {
            // This tests for a weird condition where if you update the building count, it lags behind by one change
            await buildingGroupCount.setValue('2')
            await vi.advanceTimersByTimeAsync(500) // Debounced recalc
            expect(effectiveBuildings.text()).toBe('2.00')
            expect(buildingsRemaining.text()).toBe('0.00')

            await buildingGroupCount.setValue('10')
            await vi.advanceTimersByTimeAsync(500) // Debounced recalc
            expect(effectiveBuildings.text()).toBe('10.00')
            expect(buildingsRemaining.text()).toBe('0.00')
          })
        })

        describe('disabled', () => {
          it('should disable the sync when a second group is added', async () => {
          // Add a new group
            await addGroupButton.trigger('click')

            expect(product.buildingGroupItemSync).toBe(false)
            expect(toggleSyncButton.text()).toBe('Disabled')
          })

          it('when singular group, when product is edited group should NOT be kept in sync', async () => {
            product.buildingGroupItemSync = false

            await itemBuildingCount.setValue('2')
            await vi.advanceTimersByTimeAsync(500) // Debounced recalc

            expect(product.buildingRequirements.amount).toBe(2)
            expect(product.buildingGroups[0].buildingCount).toBe(1)
            expect(buildingGroupCount.attributes('value')).toBe('1')
          })

          it('when singular group, when building group is edited product should NOT be kept in sync', async () => {
            product.buildingGroupItemSync = false

            await buildingGroupCount.setValue('2')
            await vi.advanceTimersByTimeAsync(500) // Debounced recalc

            expect((itemBuildingCount.element as HTMLInputElement).value).toBe('1')
            expect(product.buildingRequirements.amount).toBe(1)
          })

          it('should update the effective buildings correctly (out of sync)', async () => {
            // Put it in sync first so we can test the out of sync state
            expect(product.buildingGroupItemSync).toBe(true)

            // Update the product's building count
            await itemBuildingCount.setValue('13')
            await vi.advanceTimersByTimeAsync(500) // Debounced recalc

            // It should have synced the building count to the building group
            expect(effectiveBuildings.text()).toBe('13.00')

            // Take it out of sync now
            await toggleSyncButton.trigger('click')
            expect(product.buildingGroupItemSync).toBe(false)

            // Modify the product building count again
            await itemBuildingCount.setValue('15')
            await vi.advanceTimersByTimeAsync(500) // Debounced recalc

            // Expect it not to have changed the effective buildings, and there should be a remainder.
            // NOTE: the remaining-buildings span is :key'd by its value, so the element is
            // replaced when the value changes — it must be re-found, not cached.
            expect(effectiveBuildings.text()).toBe('13.00')
            expect(subject.find(`[id="${factory.id}-${product.id}-remaining-buildings"]`).text()).toBe('2.00')
          })
        })
      })
    })

    describe('deleting groups', () => {
      beforeEach(async () => {
        // Add a new group
        await addGroupButton.trigger('click')
      })

      it('should remove the building group correctly', async () => {
        const expectedGroupId = product.buildingGroups[1].id
        const expectedGroupBuildingCount = subject.find(`[id="${factory.id}-${expectedGroupId}-building-count"]`)
        const deleteButton = subject.find(`[id="${factory.id}-${buildingGroup.id}-delete"]`)

        await deleteButton.trigger('click')

        expect(product.buildingGroups).toHaveLength(1)
        expect(product.buildingGroups[0].id).toBe(expectedGroupId)
        expect(expectedGroupBuildingCount.exists()).toBe(true)
      })

      it('should show correct sync status when deleting the 2nd to last remaining group', async () => {
        // Add another group
        await addGroupButton.trigger('click')

        // Get the 2nd and 3rd group IDs and trigger their delete buttons
        const secondGroupId = product.buildingGroups[1].id
        const thirdGroupId = product.buildingGroups[2].id

        const secondGroupDeleteButton = subject.find(`[id="${factory.id}-${secondGroupId}-delete"]`)
        const thirdGroupDeleteButton = subject.find(`[id="${factory.id}-${thirdGroupId}-delete"]`)

        await secondGroupDeleteButton.trigger('click')
        await thirdGroupDeleteButton.trigger('click')

        // Deleting groups keeps sync disabled to preserve intentional imbalances (BG-C-D-12)
        expect(toggleSyncButton.text()).toBe('Disabled')
        expect(product.buildingGroupItemSync).toBe(false)
      })
    })

    describe('spot checks', () => {
      // TODO: The group parts model holds ONE amount per part, so a recipe where the same
      // part is both an ingredient and a byproduct (e.g. distilled silica's water) cannot
      // represent both sides. Requires a data model change (split ingredient/output parts).
      it.skip('should display distilled silica which has an input that is also and byproduct (water)', () => {
        addProductToFactory(factory, {
          id: 'Silica',
          amount: 27,
          recipe: 'Alternate_Silica_Distilled',
        })
        product = factory.products[1]
        product.buildingGroupsTrayOpen = true
        buildingGroup = product.buildingGroups[0]
        calculateFactories([factory], gameData)
        subject = mountProduct(factory)

        const waterInput = subject.find(`[id="${factory.id}-${buildingGroup.id}-ingredients-Water-amount"]`)
        const waterOutput = subject.find(`[id="${factory.id}-${buildingGroup.id}-products-Water-amount"]`)

        expect(waterInput.attributes('value')).toBe('10')
        expect(waterOutput.attributes('value')).toBe('8')
      })
    })
  })

  describe('power producers', () => {
    let powerProducer: FactoryPowerProducer

    beforeEach(() => {
      addPowerProducerToFactory(factory, {
        building: 'generatornuclear',
        powerAmount: 2500,
        recipe: 'GeneratorNuclear_NuclearFuelRod',
        updated: FactoryPowerChangeType.Power,
      })
      powerProducer = factory.powerProducers[0]
      powerProducer.buildingGroupsTrayOpen = true // This needs to exist or nothing renders
      buildingGroup = powerProducer.buildingGroups[0]
      calculateFactories([factory], gameData)
      subject = mountPowerProducer(factory)

      // Retarget all elements
      addGroupButton = subject.find(`[id="${factory.id}-add-building-group"]`)
      buildingGroupCount = subject.find(`[id="${factory.id}-${buildingGroup.id}-building-count"]`)
      buildingGroupClock = subject.find(`[id="${factory.id}-${buildingGroup.id}-clock"]`)
      buildingGroupPowerUsed = subject.find(`[id="${factory.id}-${buildingGroup.id}-power"]`)
      effectiveBuildings = subject.find(`[id="${factory.id}-${powerProducer.id}-effective-buildings"]`)
      buildingsRemaining = subject.find(`[id="${factory.id}-${powerProducer.id}-remaining-buildings"]`)
      itemBuildingCount = subject.find(`[id="${factory.id}-${powerProducer.id}-building-count"]`)
      toggleSyncButton = subject.find(`[id="${factory.id}-${powerProducer.id}-toggle-sync"]`)
    })

    describe('adding 2nd group', () => {
      let newBuildingGroup: BuildingGroup

      beforeEach(async () => {
        const button = subject.find(`[id="${factory.id}-add-building-group"]`)
        await button.trigger('click')

        newBuildingGroup = powerProducer.buildingGroups[1]
      })

      it('should add a new power producer group with correct metrics', () => {
        const count = subject.find(`[id="${factory.id}-${newBuildingGroup.id}-building-count"]`)
        expect(count.exists()).toBe(true)
        expect(count.attributes('value')).toBe('1')

        const clock = subject.find(`[id="${factory.id}-${newBuildingGroup.id}-clock"]`)
        expect(clock.attributes('value')).toBe('100')
      })

      it('should add a power producer with the correct parts (1-building default)', () => {
        const fuelRodAmount = subject.find(`[id="${factory.id}-${newBuildingGroup.id}-parts-NuclearFuelRod-amount"]`)

        expect(fuelRodAmount.exists()).toBe(true)
        expect(fuelRodAmount.attributes('value')).toBe(String(newBuildingGroup.parts.NuclearFuelRod))
        expect(newBuildingGroup.parts.NuclearFuelRod).toBeGreaterThan(0)

        const waterAmount = subject.find(`[id="${factory.id}-${newBuildingGroup.id}-parts-Water-amount"]`)

        expect(waterAmount.exists()).toBe(true)
        expect(waterAmount.attributes('value')).toBe(String(newBuildingGroup.parts.Water))

        const nuclearWasteAmount = subject.find(`[id="${factory.id}-${newBuildingGroup.id}-parts-NuclearWaste-amount"]`)

        expect(nuclearWasteAmount.exists()).toBe(true)
        expect(nuclearWasteAmount.attributes('value')).toBe(String(newBuildingGroup.parts.NuclearWaste))

        // Expect there to only be one count of nuclear waste, it should not have multiple elements of the same ID
        expect(subject.findAll(`[id="${factory.id}-${newBuildingGroup.id}-parts-NuclearWaste-amount"]`)).toHaveLength(1)
      })

      it('should display power production', () => {
        const power = subject.find(`[id="${factory.id}-${newBuildingGroup.id}-power"]`)
        expect(power.text()).toBe(formatMw(newBuildingGroup.powerProduced))
      })
    })

    describe('editing groups', () => {
      describe('group<->powerproducer sync', () => {
        beforeEach(() => {
          powerProducer.buildingGroupItemSync = true
        })

        it('should be enabled by default', () => {
          expect(powerProducer.buildingGroupItemSync).toBe(true)
          expect(toggleSyncButton.text()).toBe('Enabled')
        })

        it('should be disabled when a new group is added', async () => {
          const button = subject.find(`[id="${factory.id}-add-building-group"]`)
          await button.trigger('click')

          expect(powerProducer.buildingGroupItemSync).toBe(false)
          expect(toggleSyncButton.text()).toBe('Disabled')
        })

        it('should update the power producer when enabled and the building count is changed (single group)', async () => {
          const count = subject.find(`[id="${factory.id}-${buildingGroup.id}-building-count"]`)
          await count.setValue('2')
          await vi.advanceTimersByTimeAsync(500) // Debounced recalc

          const powerProducerBuildingCount = subject.find(`[id="${factory.id}-${powerProducer.id}-building-count"]`)
          expect(powerProducerBuildingCount.attributes('value')).toBe('2')
        })

        it('should update the power producer when enabled and the building count is changed (multi-group)', async () => {
        // Add another group
          await addGroupButton.trigger('click')

          // Re-enable the sync as it's disabled when a new group is added
          await subject.find(`[id="${factory.id}-${powerProducer.id}-toggle-sync"]`).trigger('click')

          // Set new group's building counts to 10
          const newGroupCount = subject.find(`[id="${factory.id}-${powerProducer.buildingGroups[1].id}-building-count"]`)
          await newGroupCount.setValue('10')
          await vi.advanceTimersByTimeAsync(500) // Debounced recalc
          expect(powerProducer.buildingGroups[1].buildingCount).toBe(10)

          // Set original building count to 2, totalling to 12
          const buildingCount = subject.find(`[id="${factory.id}-${buildingGroup.id}-building-count"]`)
          await buildingCount.setValue('2')
          await vi.advanceTimersByTimeAsync(500) // Debounced recalc

          const powerProducerBuildingCount = subject.find(`[id="${factory.id}-${powerProducer.id}-building-count"]`)
          expect(powerProducerBuildingCount.attributes('value')).toBe('12')
          expect(powerProducer.buildingCount).toBe(12)
        })
      })

      it('should update the effective buildings correctly when a building group is synced', async () => {
        // This tests for a weird condition where if you update the building count, it lags behind by one change
        await buildingGroupCount.setValue('3')
        await vi.advanceTimersByTimeAsync(500) // Debounced recalc

        // There's a debounce delay of 250ms, so make the test wait
        await vi.advanceTimersByTimeAsync(1000)
        expect(effectiveBuildings.text()).toBe('3.00')
        expect(buildingsRemaining.text()).toBe('0.00')

        await buildingGroupCount.setValue('13')
        await vi.advanceTimersByTimeAsync(500) // Debounced recalc
        expect(effectiveBuildings.text()).toBe('13.00')
        expect(buildingsRemaining.text()).toBe('0.00')
      })

      describe('rebalancing', () => {
        describe('multiple groups', () => {
          let newGroup: BuildingGroup
          let newGroupBuildings: any
          let newGroupClock: any

          beforeEach(async () => {
            await addGroupButton.trigger('click')
            newGroup = powerProducer.buildingGroups[1]
            newGroupBuildings = subject.find(`[id="${factory.id}-${newGroup.id}-building-count"]`)
            newGroupClock = subject.find(`[id="${factory.id}-${newGroup.id}-clock"]`)
            await newGroupBuildings.setValue('1')
            await vi.advanceTimersByTimeAsync(500) // Debounced recalc
            // Also enable sync
            await toggleSyncButton.trigger('click')

            expect(buildingGroupCount.attributes('value')).toBe('1')
            expect(newGroupBuildings.attributes('value')).toBe('1')
          })

          it('should not rebalance when buildings are updated', async () => {
            await buildingGroupCount.setValue('2')
            await vi.advanceTimersByTimeAsync(500) // Debounced recalc
            // There's a debounce delay of 250ms, so make the test wait
            await vi.advanceTimersByTimeAsync(1000)

            expect(buildingGroupCount.attributes('value')).toBe('2')
            expect(newGroupBuildings.attributes('value')).toBe('1')
            expect(buildingGroupClock.attributes('value')).toBe('100')
            expect(newGroupClock.attributes('value')).toBe('100')
            expect(effectiveBuildings.text()).toBe('3.00')

            // Because this is in sync, the product building count should also be 3
            expect(itemBuildingCount.attributes('value')).toBe('3')
          })

          it('should not rebalance when overclock updated ', async () => {
            await buildingGroupClock.setValue('200')
            await vi.advanceTimersByTimeAsync(500) // Debounced recalc
            // There's a debounce delay of 250ms, so make the test wait
            await vi.advanceTimersByTimeAsync(1000)

            expect(buildingGroupCount.attributes('value')).toBe('1')
            expect(newGroupBuildings.attributes('value')).toBe('1')
            expect(buildingGroupClock.attributes('value')).toBe('200')
            expect(newGroupClock.attributes('value')).toBe('100')
            expect(effectiveBuildings.text()).toBe('3.00')

            // Because this is in sync, the product building count should also be 3
            expect(itemBuildingCount.attributes('value')).toBe('3')
          })
        })
      })
    })

    describe('power calculations', () => {
      it('should display power production for power producers and at the correct value', async () => {
        await buildingGroupCount.setValue('10')
        await vi.advanceTimersByTimeAsync(500) // Debounced recalc
        expect(buildingGroupPowerUsed.text()).toBe(`25,000\u00A0MW`)

        await buildingGroupCount.setValue('15')
        await vi.advanceTimersByTimeAsync(500) // Debounced recalc
        expect(buildingGroupPowerUsed.text()).toBe(`37,500\u00A0MW`)
      })
    })
  })

  // Effective buildings for a mine are counted in reference-extractor units (Miner Mk.1 on a
  // normal node), so "88 short" would mean 88 Mk.1-equivalents — meaningless to someone
  // building Mk.3s. Mines report the same figures as output instead.
  // #821: mines keep sync, so a new miner mark has to hold the quantity rather than write the
  // group's new output over it.
  describe('changing a synced mine\'s miner mark', () => {
    it('re-solves the miners and keeps the quantity', async () => {
      addProductToFactory(factory, { id: 'OreIron', amount: 480, recipe: 'Extract_OreIron' })
      const product = factory.products[0]
      product.buildingGroupsTrayOpen = true
      calculateFactories([factory], gameData)
      subject = mountProduct(factory)
      const group = product.buildingGroups[0]
      expect(group.buildingCount).toBe(8)

      const extractor = subject.findAllComponents(VSelect)
        .find(select => select.attributes('id') === `${factory.id}-${group.id}-extractor` ||
          select.find(`[id="${factory.id}-${group.id}-extractor"]`).exists())!
      extractor.vm.$emit('update:modelValue', 'minermk3')
      await vi.advanceTimersByTimeAsync(500) // Debounced recalc

      expect(product.amount).toBe(480)
      expect(group.extractorBuilding).toBe('minermk3')
      expect(group.buildingCount).toBe(2)
      expect(group.overclockPercent).toBe(100)
      expect(product.buildingGroupsHaveProblem).toBe(false)
    })
  })

  describe('extraction reports output rather than effective buildings', () => {
    let product: FactoryItem

    beforeEach(() => {
      addProductToFactory(factory, {
        id: 'Stone',
        amount: 5760,
        recipe: 'Extract_Stone',
      })
      product = factory.products[0]
      product.buildingGroupsTrayOpen = true
      // Unsynced, so the groups below stay short of the target rather than being solved to it.
      product.buildingGroupItemSync = false

      // One Miner Mk.3 on a pure node: 240 x 2 = 480/min against a 5,760/min target.
      const group = product.buildingGroups[0]
      group.extractorBuilding = 'minermk3'
      group.purity = 'pure'
      group.buildingCount = 1
      group.overclockPercent = 100

      calculateFactories([factory], gameData, { origin: 'buildingGroup' })
      subject = mountProduct(factory)
    })

    it('shows the groups\' combined rate and the shortfall in items per minute', () => {
      expect(subject.find(`[id="${factory.id}-${product.id}-effective-output"]`).text()).toBe('480/min')
      expect(subject.find(`[id="${factory.id}-${product.id}-remaining-output"]`).text()).toBe('5280/min')
      expect(subject.find(`[id="${factory.id}-${product.id}-remaining-output-verb"]`).text()).toBe('short')
    })

    it('does not render the effective buildings figure for a mine', () => {
      expect(subject.find(`[id="${factory.id}-${product.id}-effective-buildings"]`).exists()).toBe(false)
      expect(subject.find(`[id="${factory.id}-${product.id}-remaining-buildings"]`).exists()).toBe(false)
    })

    // 5,280/min short: every purity is offered so the user doesn't have to guess which nodes
    // the hint assumes. Counts are buildings at 100%, the same unit as the rest of the row.
    it('hints how many of each miner would close the gap, per purity', () => {
      // The separating spaces are CSS margins, so the DOM text runs the pills together.
      const hints = subject.find(`[id="${factory.id}-${product.id}-shortfall-hints"]`).text()

      // Impure halves the rate: 30 / 60 / 120 per minute
      expect(hints).toContain('Impure:Mk.1: 176|Mk.2: 88|Mk.3: 44')
      // Normal: 60 / 120 / 240
      expect(hints).toContain('Normal:Mk.1: 88|Mk.2: 44|Mk.3: 22')
      // Pure doubles it: 120 / 240 / 480
      expect(hints).toContain('Pure:Mk.1: 44|Mk.2: 22|Mk.3: 11')
    })

    // Crude Oil has one extractor, so naming it in every pill says only what the building
    // group above it already says. It is also the clearest case for fractional counts:
    // rounding 0.25 up to 1 would advise four times the extractor the gap needs.
    it('names no building, and counts part buildings, for a single-extractor resource', () => {
      const oilFactory = newFactory('Oil')
      addProductToFactory(oilFactory, { id: 'LiquidOil', amount: 180, recipe: 'Extract_LiquidOil' })
      const oil = oilFactory.products[0]
      oil.buildingGroupsTrayOpen = true
      oil.buildingGroupItemSync = false
      oil.buildingGroups[0].buildingCount = 1 // 120/min of 180, so 60/min short
      oil.buildingGroups[0].purity = 'normal'
      oil.buildingGroups[0].overclockPercent = 100
      calculateFactories([oilFactory], gameData, { origin: 'buildingGroup' })

      const hints = mountProduct(oilFactory).find(`[id="${oilFactory.id}-${oil.id}-shortfall-hints"]`).text()

      expect(hints).not.toContain('Oil Extractor')
      // 60/min short against 60 / 120 / 240 per minute by purity
      expect(hints).toBe('To cover the shortfall, add the equivalent of:Impure:1Normal:0.5Pure:0.25')
    })

    it('drops the hint once the mine is no longer short', () => {
      product.buildingGroups[0].buildingCount = 12 // 12 x 480 = 5,760
      calculateFactories([factory], gameData, { origin: 'buildingGroup' })
      subject = mountProduct(factory)

      expect(subject.find(`[id="${factory.id}-${product.id}-shortfall-hints"]`).exists()).toBe(false)
    })
  })

  it('never hints for an ordinary product, which has only one building', () => {
    addProductToFactory(factory, { id: 'IronIngot', amount: 300, recipe: 'IngotIron' })
    const product = factory.products[0]
    product.buildingGroupsTrayOpen = true
    product.buildingGroups[0].buildingCount = 1 // 9 buildings short
    calculateFactories([factory], gameData, { origin: 'buildingGroup' })
    subject = mountProduct(factory)

    expect(subject.find(`[id="${factory.id}-${product.id}-remaining-buildings"]`).exists()).toBe(true)
    expect(subject.find(`[id="${factory.id}-${product.id}-shortfall-hints"]`).exists()).toBe(false)
  })
})

// An Alien Power Augmenter's groups always follow the item, so a gap between the two is the sync
// mid-flight, never something the user is being asked to close. The balancing controls that go
// with a gap were already hidden for them; the per-group Trim/Satisfy button and the shortfall
// hint were not, so a plain decrease still put both on screen.
describe('Component: BuildingGroups (always-synced buildings)', () => {
  let factory: Factory
  let producer: FactoryPowerProducer

  const addProducer = (building: string, recipe: string) => {
    setActivePinia(createPinia())
    factory = newFactory('Alien Power')
    addPowerProducerToFactory(factory, {
      building,
      buildingAmount: 3,
      recipe,
      updated: FactoryPowerChangeType.Building,
    })
    producer = factory.powerProducers[0]
    producer.buildingGroupsTrayOpen = true
    calculateFactories([factory], gameData)
  }

  // What a mid-edit factory looks like: the item has moved, the group has not caught up yet.
  const leaveGroupShort = () => {
    producer.buildingGroups[0].buildingCount = 1
  }

  const balanceButton = (subject: VueWrapper<any>) =>
    subject.find(`[id="${factory.id}-${producer.buildingGroups[0].id}-balance"]`)

  const shortfallHints = (subject: VueWrapper<any>) =>
    subject.find(`[id="${factory.id}-${producer.id}-shortfall-hints"]`)

  describe('an Alien Power Augmenter', () => {
    beforeEach(() => addProducer('alienpoweraugmenter', 'AlienPowerAugmenter'))

    it('offers no Trim or Satisfy on a group that is behind the item', async () => {
      leaveGroupShort()
      const subject = mountPowerProducer(factory)
      await nextTick()

      expect(balanceButton(subject).exists()).toBe(false)
    })

    it('hints at no shortfall to cover', async () => {
      leaveGroupShort()
      const subject = mountPowerProducer(factory)
      await nextTick()

      expect(shortfallHints(subject).exists()).toBe(false)
      expect(subject.text()).not.toContain('To cover the shortfall')
    })
  })

  // The same state on a generator the user really does have to balance by hand, so the assertions
  // above are about the augmenter rather than about the fixture failing to produce a gap.
  describe('a nuclear generator', () => {
    beforeEach(() => addProducer('generatornuclear', 'GeneratorNuclear_NuclearFuelRod'))

    it('still offers Trim or Satisfy on a group that is behind the item', async () => {
      leaveGroupShort()
      const subject = mountPowerProducer(factory)
      await nextTick()

      expect(balanceButton(subject).exists()).toBe(true)
    })

    it('still hints at what would cover the shortfall', async () => {
      leaveGroupShort()
      const subject = mountPowerProducer(factory)
      await nextTick()

      expect(shortfallHints(subject).exists()).toBe(true)
    })
  })
})
