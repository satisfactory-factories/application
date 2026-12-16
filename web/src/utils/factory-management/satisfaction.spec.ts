import { beforeEach, describe, expect, it } from 'vitest'
import { Factory, FactoryPowerChangeType } from '@/interfaces/planner/FactoryInterface'
import { create220Scenario } from '@/utils/factory-setups/220-byproduct-only-part'
import { create545Scenario } from '@/utils/factory-setups/545-byproduct-only-part'
import { addProductToFactory } from '@/utils/factory-management/products'
import {
  addShortageToFactory,
  convertWasteToGeneratorFuel,
  showByProductChip,
  showExportedChip,
  showExtractedChip, showImportedChip,
  showInternalChip,
  showManuallyGatheredChip,
  showProductChip,
  showRecycledChip,
  showSatisfactionItemButton,
  showUnpackagedChip,
} from '@/utils/factory-management/satisfaction'
import { calculateFactories, newFactory } from '@/utils/factory-management/factory'
import { gameData } from '@/utils/gameData'
import { addInputToFactory, getAllInputs, getInput } from '@/utils/factory-management/inputs'
import { create338Scenario } from '@/utils/factory-setups/338-satisfaction-chips'
import { create243Scenario } from '@/utils/factory-setups/243-water-recycling'
import { addPowerProducerToFactory } from '@/utils/factory-management/power'
import { getFactoryStatuses } from '@/utils/factory-management/status'

describe('satisfaction', () => {
  let factories: Factory[]
  let mockFactory: Factory
  beforeEach(() => {
    factories = create220Scenario().getFactories()
    mockFactory = factories[0]
    calculateFactories(factories, gameData)
  })

  describe('showSatisfactionItemButton', () => {
    it('should return null if no part was found', () => {
      expect(showSatisfactionItemButton(mockFactory, 'nonExistentPart', 'addProduct')).toBeNull()
    })

    describe('addProduct', () => {
      it('should should NOT show if there is already a product', () => {
        expect(showSatisfactionItemButton(mockFactory, 'SteelPlateReinforced', 'addProduct')).toBe(false)
      })
      it('should show for a part that is not a byproduct, and is not satisfied', () => {
        // SteelPlate is an ingredient of EncasedIndustrialBeam
        expect(showSatisfactionItemButton(mockFactory, 'SteelPlate', 'addProduct')).toBe(true)
      })
      it('should NOT show for a part that is raw', () => {
        // Add a product that requires a raw ingredient
        addProductToFactory(mockFactory, {
          id: 'IronIngot',
          amount: 10,
          recipe: 'IngotIron',
        })
        calculateFactories(factories, gameData)

        // Reversed by design: an unmet raw part is a shortage like any other now, and
        // "+ Product" is how you mine it here.
        expect(showSatisfactionItemButton(mockFactory, 'OreIron', 'addProduct')).toBe(true)
      })
      it('should NOT show for a part that is satisfied', () => {
        // Add import to satisfy the part
        const steelFac = newFactory('Steel 2')
        addProductToFactory(steelFac, {
          id: 'SteelPlate',
          amount: 1000,
          recipe: 'SteelPlate',
        })
        factories.push(steelFac)
        addInputToFactory(mockFactory, {
          factoryId: steelFac.id,
          outputPart: 'SteelPlate',
          amount: 1000,
        })
        calculateFactories(factories, gameData)

        // SteelPlateReinforced is now satisfied
        expect(showSatisfactionItemButton(mockFactory, 'SteelPlate', 'addProduct')).toBe(false)
      })
      // #545: being a byproduct of something else is no reason to refuse making it on purpose.
      // Heavy Oil Residue falls out of Plastic here, and Alt: Heavy Oil Residue makes it outright.
      it('should show for a byproduct within the factory that the game can also make outright', () => {
        expect(showSatisfactionItemButton(mockFactory, 'HeavyOilResidue', 'addProduct')).toBe(true)
      })
      it('should NOT show for a byproduct within the factory that nothing can make outright', () => {
        const byProductOnly = create545Scenario().getFactories()
        calculateFactories(byProductOnly, gameData)

        expect(showSatisfactionItemButton(byProductOnly[0], 'DissolvedSilica', 'addProduct')).toBe(false)
      })
      it('should NOT show for a part that is already a product within the factory', () => {
        addProductToFactory(mockFactory, {
          id: 'SteelPlate',
          amount: 1,
          recipe: 'SteelPlate',
        })
        calculateFactories(factories, gameData)

        expect(showSatisfactionItemButton(mockFactory, 'SteelPlate', 'addProduct')).toBe(false)
      })
    })

    describe('fixProduct', () => {
      beforeEach(() => {
        // Add SteelPlates to the factory, at a deficit
        addProductToFactory(mockFactory, {
          id: 'SteelPlate',
          amount: 1,
          recipe: 'SteelPlate',
        })
      })
      it('should show if a part is a product and is not producing enough', () => {
        expect(showSatisfactionItemButton(mockFactory, 'SteelPlate', 'fixProduct')).toBe(true)
      })
    })

    describe('correctManually', () => {
      // #545: the button is the dead end, so it is only for parts nothing can make on purpose.
      it('should show for a byproduct within the factory that nothing can make outright', () => {
        const byProductOnly = create545Scenario().getFactories()
        calculateFactories(byProductOnly, gameData)

        expect(showSatisfactionItemButton(byProductOnly[0], 'DissolvedSilica', 'correctManually')).toBe(true)
      })
      it('should NOT show for a byproduct within the factory that the game can also make outright', () => {
        expect(showSatisfactionItemButton(mockFactory, 'HeavyOilResidue', 'correctManually')).toBe(false)
      })
      it('should NOT show for a byproduct-only part that is satisfied', () => {
        const byProductOnly = create545Scenario().getFactories()
        // Halve the consumer so the byproduct covers it.
        byProductOnly[0].products[1].amount = 135
        calculateFactories(byProductOnly, gameData)

        expect(showSatisfactionItemButton(byProductOnly[0], 'DissolvedSilica', 'correctManually')).toBe(false)
      })
      it('should NOT show for a product already in the factory', () => {
        addProductToFactory(mockFactory, {
          id: 'SteelPlate',
          amount: 1,
          recipe: 'SteelPlate',
        })
        expect(showSatisfactionItemButton(mockFactory, 'SteelPlate', 'correctManually')).toBe(false)
      })
      it('should NOT show for a part that can be added as a product directly', () => {
        expect(showSatisfactionItemButton(mockFactory, 'SteelPlate', 'correctManually')).toBe(false)
      })
    })

    // #545: Phase 5 Intermediates. Dark Matter Residue arrives as a byproduct of the Quantum
    // Encoder recipes and is burnt by Dark Matter Crystal faster than they supply it, so the
    // factory is short of a part it is already producing on the side - and which a Converter can
    // make outright. The planner offered "Correct Manually" and "Add to factory" (another
    // factory), but no way to make up the shortfall where it was needed.
    describe('#545: a byproduct the game can also make outright', () => {
      let darkMatterFac: Factory
      let darkMatterFactories: Factory[]

      beforeEach(() => {
        darkMatterFac = newFactory('Phase 5 Intermediates')
        darkMatterFactories = [darkMatterFac]

        // Produces 125/min Dark Matter Residue as a byproduct...
        addProductToFactory(darkMatterFac, {
          id: 'QuantumOscillator',
          amount: 5,
          recipe: 'SuperpositionOscillator',
        })
        // ...and consumes 250/min of it.
        addProductToFactory(darkMatterFac, {
          id: 'DarkMatter',
          amount: 50,
          recipe: 'DarkMatter',
        })
        calculateFactories(darkMatterFactories, gameData)
      })

      it('is short of the byproduct', () => {
        expect(darkMatterFac.parts.DarkEnergy.satisfied).toBe(false)
        expect(darkMatterFac.byProducts.find(byProduct => byProduct.id === 'DarkEnergy')).toBeDefined()
      })

      it('offers "+ Product" so the shortfall can be made in this factory', () => {
        expect(showSatisfactionItemButton(darkMatterFac, 'DarkEnergy', 'addProduct')).toBe(true)
      })

      it('does NOT tell the user to correct it manually', () => {
        expect(showSatisfactionItemButton(darkMatterFac, 'DarkEnergy', 'correctManually')).toBe(false)
      })

      it('offers "Fix Product" instead of "+ Product" once it is also a product', () => {
        addProductToFactory(darkMatterFac, {
          id: 'DarkEnergy',
          amount: 1,
          recipe: 'DarkEnergy',
        })
        calculateFactories(darkMatterFactories, gameData)

        expect(showSatisfactionItemButton(darkMatterFac, 'DarkEnergy', 'addProduct')).toBe(false)
        expect(showSatisfactionItemButton(darkMatterFac, 'DarkEnergy', 'fixProduct')).toBe(true)
        expect(showSatisfactionItemButton(darkMatterFac, 'DarkEnergy', 'correctManually')).toBe(false)
      })
    })

    describe('fixImport', () => {
      beforeEach(() => {
        // Add an import
        const steelFac = newFactory('Steel')
        addProductToFactory(steelFac, {
          id: 'SteelPlate',
          amount: 1000,
          recipe: 'SteelPlate',
        })
        factories.push(steelFac)
        addInputToFactory(mockFactory, {
          factoryId: steelFac.id,
          outputPart: 'SteelPlate',
          amount: 1,
        })
        calculateFactories(factories, gameData)
      })
      it('should show only for an imported part', () => {
        expect(showSatisfactionItemButton(mockFactory, 'SteelPlate', 'fixImport')).toBe(true)
      })
      it('should NOT show on a product that has no imports', () => {
        expect(showSatisfactionItemButton(mockFactory, 'Plastic', 'fixImport')).toBeFalsy()
      })
      it('should NOT show on a byproduct that has no imports', () => {
        expect(showSatisfactionItemButton(mockFactory, 'HeavyOilResidue', 'fixImport')).toBeFalsy()
      })
      it('should NOT show for a satisfied input part', () => {
        const steelPlateInput = getInput(mockFactory, 'SteelPlate')
        steelPlateInput.amount = 1000
        calculateFactories(factories, gameData)
        expect(showSatisfactionItemButton(mockFactory, 'SteelPlate', 'fixImport')).toBe(false)
      })
      it('should show for a unsatisfied input part', () => {
        const steelPlateInput = getInput(mockFactory, 'SteelPlate')
        steelPlateInput.amount = 1
        calculateFactories(factories, gameData)
        expect(showSatisfactionItemButton(mockFactory, 'SteelPlate', 'fixImport')).toBe(true)
      })
      describe('#339: multiple imports', () => {
        let steelFac2: Factory
        beforeEach(() => {
          steelFac2 = newFactory('Steel 2')
          addProductToFactory(steelFac2, {
            id: 'SteelPlate',
            amount: 1000,
            recipe: 'SteelPlate',
          })
          factories.push(steelFac2)
          addInputToFactory(mockFactory, {
            factoryId: steelFac2.id,
            outputPart: 'SteelPlate',
            amount: 1,
          })
        })
        it('should return "multiple" for multiple imports', () => {
          // Force all steelplate inputs to be low
          const steelPlateInputs = getAllInputs(mockFactory, 'SteelPlate')
          steelPlateInputs.forEach(input => {
            input.amount = 1
          })
          calculateFactories(factories, gameData)

          expect(showSatisfactionItemButton(mockFactory, 'SteelPlate', 'fixImport')).toBe('multiple')
        })
        it('should NOT return "multiple" for multiple imports when unsatisfied', () => {
          // Force all steelplate inputs to be satisfied
          const steelPlateInputs = getAllInputs(mockFactory, 'SteelPlate')
          steelPlateInputs.forEach(input => {
            input.amount = 1000
          })
          calculateFactories(factories, gameData)

          expect(showSatisfactionItemButton(mockFactory, 'SteelPlate', 'fixImport')).toBe(false)
        })
      })
    })

    describe('addGenerator', () => {
      beforeEach(() => {
        // Add a product needing nuclear waste (25)
        addProductToFactory(mockFactory, {
          id: 'PlutoniumPellet',
          amount: 30,
          recipe: 'Plutonium',
        })
        calculateFactories(factories, gameData)
      })

      it('should return true for a nuclear part that requires a generator', () => {
        expect(showSatisfactionItemButton(mockFactory, 'NuclearWaste', 'addGenerator')).toBe(true)
      })

      it('should return false for a nuclear part that has a generator', () => {
        // Add a generator for NuclearWaste
        addPowerProducerToFactory(mockFactory, {
          building: 'generatornuclear',
          buildingAmount: 1,
          recipe: 'GeneratorNuclear_NuclearFuelRod',
          updated: FactoryPowerChangeType.Building,
        })
        calculateFactories(factories, gameData)
        expect(showSatisfactionItemButton(mockFactory, 'NuclearWaste', 'addGenerator')).toBe(false)
      })

      it('should ignore non nuclear parts', () => {
        expect(showSatisfactionItemButton(mockFactory, 'SteelPlate', 'addGenerator')).toBe(false)
      })
    })

    describe('fixGenerator', () => {
      beforeEach(() => {
        // Add a product needing nuclear waste (25)
        addProductToFactory(mockFactory, {
          id: 'PlutoniumPellet',
          amount: 30,
          recipe: 'Plutonium',
        })
        calculateFactories(factories, gameData)
      })

      it('should not show if the part is not a nuclear part', () => {
        expect(showSatisfactionItemButton(mockFactory, 'SteelPlate', 'fixGenerator')).toBe(false)
      })

      it('should not show if there is no generator', () => {
        expect(showSatisfactionItemButton(mockFactory, 'NuclearWaste', 'fixGenerator')).toBe(false)
      })

      it('should not show if the part is satisfied', () => {
        addPowerProducerToFactory(mockFactory, {
          building: 'generatornuclear',
          buildingAmount: 100, // Will deffo be satisfied lol
          recipe: 'GeneratorNuclear_NuclearFuelRod',
          updated: FactoryPowerChangeType.Building,
        })
        calculateFactories(factories, gameData)

        expect(showSatisfactionItemButton(mockFactory, 'NuclearWaste', 'fixGenerator')).toBe(false)
      })

      it('should show if there is already a generator and it is insufficient', () => {
        // Add a generator for NuclearWaste
        addPowerProducerToFactory(mockFactory, {
          building: 'generatornuclear',
          buildingAmount: 1,
          recipe: 'GeneratorNuclear_NuclearFuelRod',
          updated: FactoryPowerChangeType.Building,
        })
        calculateFactories(factories, gameData)

        expect(showSatisfactionItemButton(mockFactory, 'NuclearWaste', 'fixGenerator')).toBe(true)
      })

      it('should not show if there is more than 1 generator group', () => {
        // Add a generator for NuclearWaste
        addPowerProducerToFactory(mockFactory, {
          building: 'generatornuclear',
          buildingAmount: 1,
          recipe: 'GeneratorNuclear_NuclearFuelRod',
          updated: FactoryPowerChangeType.Building,
        })
        addPowerProducerToFactory(mockFactory, {
          building: 'generatornuclear',
          buildingAmount: 1,
          recipe: 'GeneratorNuclear_NuclearFuelRod',
          updated: FactoryPowerChangeType.Building,
        })
        calculateFactories(factories, gameData)

        expect(showSatisfactionItemButton(mockFactory, 'NuclearWaste', 'fixGenerator')).toBe(false)
      })
    })

    describe('fixGeneratorManually', () => {
      beforeEach(() => {
        // Add a product needing nuclear waste (25)
        addProductToFactory(mockFactory, {
          id: 'PlutoniumPellet',
          amount: 30,
          recipe: 'Plutonium',
        })
        addPowerProducerToFactory(mockFactory, {
          building: 'generatornuclear',
          buildingAmount: 1,
          recipe: 'GeneratorNuclear_NuclearFuelRod',
          updated: FactoryPowerChangeType.Building,
        })
        calculateFactories(factories, gameData)
      })
      it('should NOT show if there is only one group', () => {
        expect(showSatisfactionItemButton(mockFactory, 'NuclearWaste', 'fixGeneratorManually')).toBe(false)
      })

      it('should show if there is more than one group', () => {
        addPowerProducerToFactory(mockFactory, {
          building: 'generatornuclear',
          buildingAmount: 1,
          recipe: 'GeneratorNuclear_NuclearFuelRod',
          updated: FactoryPowerChangeType.Building,
        })
        calculateFactories(factories, gameData)
        expect(showSatisfactionItemButton(mockFactory, 'NuclearWaste', 'fixGeneratorManually')).toBe(true)
      })
    })

    describe('addToFactory', () => {
      it('should show for a part that is not satisfied', () => {
        expect(showSatisfactionItemButton(mockFactory, 'SteelPlate', 'addToFactory')).toBe(true)
      })
      // #545: another factory can only make what some factory could make.
      it('should NOT show for a part that nothing can make outright', () => {
        const byProductOnly = create545Scenario().getFactories()
        calculateFactories(byProductOnly, gameData)

        expect(showSatisfactionItemButton(byProductOnly[0], 'DissolvedSilica', 'addToFactory')).toBe(false)
      })
      it('should NOT show for a part that is raw', () => {
        addProductToFactory(mockFactory, {
          id: 'IronIngot',
          amount: 10,
          recipe: 'IngotIron',
        })
        calculateFactories(factories, gameData)

        // Reversed by design: importing ore from a mine factory is exactly what should be
        // offered now that nothing supplies it for free.
        expect(showSatisfactionItemButton(mockFactory, 'OreIron', 'addToFactory')).toBe(true)
      })
      it('should NOT show for a part that is satisfied', () => {
        const steelFac = newFactory('Steel 2')
        addProductToFactory(steelFac, {
          id: 'SteelPlate',
          amount: 1000,
          recipe: 'SteelPlate',
        })
        factories.push(steelFac)
        addInputToFactory(mockFactory, {
          factoryId: steelFac.id,
          outputPart: 'SteelPlate',
          amount: 1000,
        })
        calculateFactories(factories, gameData)

        expect(showSatisfactionItemButton(mockFactory, 'SteelPlate', 'addToFactory')).toBe(false)
      })
      it('should NOT show for nuclear waste', () => {
        addProductToFactory(mockFactory, {
          id: 'PlutoniumPellet',
          amount: 30,
          recipe: 'Plutonium',
        })
        calculateFactories(factories, gameData)

        expect(showSatisfactionItemButton(mockFactory, 'NuclearWaste', 'addToFactory')).toBe(false)
      })
    })
  })

  describe('addShortageToFactory', () => {
    it('should add the shortage as a product on the target factory and import it back', () => {
      const targetFactory = newFactory('Steel Plates')
      factories.push(targetFactory)

      const shortage = Math.abs(mockFactory.parts.SteelPlate.amountRemaining)
      expect(shortage).toBeGreaterThan(0)

      addShortageToFactory(mockFactory, targetFactory, 'SteelPlate', 'SteelPlate', Math.abs(mockFactory.parts.SteelPlate.amountRemaining))
      calculateFactories(factories, gameData)

      expect(targetFactory.products).toHaveLength(1)
      expect(targetFactory.products[0].id).toBe('SteelPlate')
      expect(targetFactory.products[0].amount).toBe(shortage)
      expect(getInput(mockFactory, 'SteelPlate').amount).toBe(shortage)
      expect(mockFactory.parts.SteelPlate.satisfied).toBe(true)
    })

    it('should bump the existing product and input when the target factory already supplies the part', () => {
      const targetFactory = newFactory('Steel Plates')
      factories.push(targetFactory)
      addProductToFactory(targetFactory, {
        id: 'SteelPlate',
        amount: 10,
        recipe: 'SteelPlate',
      })
      addInputToFactory(mockFactory, {
        factoryId: targetFactory.id,
        outputPart: 'SteelPlate',
        amount: 10,
      })
      calculateFactories(factories, gameData)

      const shortage = Math.abs(mockFactory.parts.SteelPlate.amountRemaining)
      expect(shortage).toBeGreaterThan(0)

      addShortageToFactory(mockFactory, targetFactory, 'SteelPlate', 'SteelPlate', Math.abs(mockFactory.parts.SteelPlate.amountRemaining))
      calculateFactories(factories, gameData)

      expect(targetFactory.products).toHaveLength(1)
      expect(targetFactory.products[0].amount).toBe(10 + shortage)
      expect(mockFactory.inputs).toHaveLength(1)
      expect(getInput(mockFactory, 'SteelPlate').amount).toBe(10 + shortage)
      expect(mockFactory.parts.SteelPlate.satisfied).toBe(true)
    })
  })

  describe('chips', () => {
    // Adds an Unpackage Oil product covering the factory's entire crude oil demand
    const addUnpackagedOilToCoverDemand = (factory: Factory) => {
      addProductToFactory(factory, {
        id: 'LiquidOil',
        amount: factory.parts.LiquidOil.amountRequired,
        recipe: 'UnpackageOil',
      })
    }

    beforeEach(() => {
      factories = create338Scenario().getFactories()
      mockFactory = factories[0]
      calculateFactories(factories, gameData)
    })

    describe('showProductChip', () => {
      it('should show for a product', () => {
        expect(showProductChip(mockFactory, 'Plastic')).toBe(true)
      })
      it('should NOT show for a byproduct only', () => {
        expect(showProductChip(mockFactory, 'PolymerResin')).toBe(false)
      })
      it('should NOT show for a raw part', () => {
        expect(showProductChip(mockFactory, 'LiquidOil')).toBe(false)
      })
      it('should show when a part is both a product and a byproduct', () => {
        expect(showProductChip(mockFactory, 'HeavyOilResidue')).toBe(true)
      })
      it('should NOT show for import only parts', () => {
        // SteelPlate is imported thanks to the template
        expect(showProductChip(mockFactory, 'SteelPlate')).toBe(false)
      })
    })

    describe('showByProductChip', () => {
      it('should show for a byproduct', () => {
        expect(showByProductChip(mockFactory, 'PolymerResin')).toBe(true)
      })
      it('should NOT show for a product only', () => {
        expect(showByProductChip(mockFactory, 'Plastic')).toBe(false)
      })
      it('should NOT show for a raw part', () => {
        expect(showByProductChip(mockFactory, 'LiquidOil')).toBe(false)
      })
      it('should show when a part is both a product and a byproduct', () => {
        expect(showByProductChip(mockFactory, 'HeavyOilResidue')).toBe(true)
      })
      it('should NOT show for import only parts', () => {
        // SteelPlate is imported thanks to the template
        expect(showByProductChip(mockFactory, 'SteelPlate')).toBe(false)
      })
    })

    describe('showImportedChip', () => {
      it('should show for an imported part', () => {
        expect(showImportedChip(mockFactory, 'SteelPlate')).toBe(true)
      })
      it('should show for a part that is both a product and imported', () => {
        // Add SteelPlate as a product
        addProductToFactory(mockFactory, {
          id: 'SteelPlate',
          amount: 1000,
          recipe: 'SteelPlate',
        })
        calculateFactories(factories, gameData)
        expect(showImportedChip(mockFactory, 'SteelPlate')).toBe(true)
      })
      it('should NOT show for a product only', () => {
        expect(showImportedChip(mockFactory, 'Plastic')).toBe(false)
      })
      it('should NOT show for a byproduct only', () => {
        expect(showImportedChip(mockFactory, 'PolymerResin')).toBe(false)
      })
      it('should NOT show for a raw part', () => {
        expect(showImportedChip(mockFactory, 'LiquidOil')).toBe(false)
      })
    })

    describe('showExportedChip', () => {
      it('should show on the factory another factory imports from', () => {
        // The Steel factory supplies mockFactory's SteelPlate import
        expect(showExportedChip(factories[1], 'SteelPlate')).toBe(true)
      })
      it('should NOT show on the importing side of the same link', () => {
        expect(showExportedChip(mockFactory, 'SteelPlate')).toBe(false)
      })
      it('should NOT show for a product nobody has asked for', () => {
        expect(showExportedChip(mockFactory, 'Plastic')).toBe(false)
      })
      it('should stop showing once the import is removed', () => {
        mockFactory.inputs = []
        calculateFactories(factories, gameData)
        expect(showExportedChip(factories[1], 'SteelPlate')).toBe(false)
      })
    })

    describe('showManuallyGatheredChip', () => {
      // Mycelia has no extractor in the game — you walk up to it and press E — so the planner
      // takes it as gathered by hand rather than reporting a shortage nobody could act on.
      // Fabric needs Mycelia (hand-gathered), the ingots need Iron Ore (mineable). One factory
      // wanting both is the clearest statement of where the line now sits.
      const mixedFactory = () => {
        const factory = newFactory('Mixed', 9, 9)
        addProductToFactory(factory, { id: 'Fabric', amount: 30, recipe: 'Fabric' })
        addProductToFactory(factory, { id: 'IronIngot', amount: 30, recipe: 'IngotIron' })
        calculateFactories([factory], gameData)
        return factory
      }

      it('should show for a raw part the game gives no extractor for', () => {
        const factory = mixedFactory()
        expect(factory.parts.Mycelia.amountSuppliedViaRaw).toBeGreaterThan(0)
        expect(showManuallyGatheredChip(factory, 'Mycelia')).toBe(true)
        expect(factory.parts.Mycelia.satisfied).toBe(true)
      })
      // Iron Ore is mineable, so it is a shortage rather than something handed over.
      it('should NOT show for a raw part that can be extracted', () => {
        const factory = mixedFactory()
        expect(factory.parts.OreIron.amountSuppliedViaRaw).toBe(0)
        expect(showManuallyGatheredChip(factory, 'OreIron')).toBe(false)
        expect(factory.parts.OreIron.satisfied).toBe(false)
      })
      it('should NOT show for a product', () => {
        expect(showManuallyGatheredChip(mockFactory, 'Plastic')).toBe(false)
      })
      it('should NOT show for an extractable raw part left short', () => {
        expect(showManuallyGatheredChip(mockFactory, 'LiquidOil')).toBe(false)
      })
    })

    describe('showExtractedChip', () => {
      it('should show for a raw part the factory mines itself', () => {
        const mine = newFactory('Copper Mine', 9, 9)
        addProductToFactory(mine, {
          id: 'OreCopper',
          amount: 120,
          recipe: 'Extract_OreCopper',
        })
        calculateFactories([mine], gameData)

        expect(showExtractedChip(mine, 'OreCopper')).toBe(true)
      })
      // Unpackaging supplies the raw part, but it is not extraction. #431
      it('should NOT show for a raw part supplied by unpackaging', () => {
        addUnpackagedOilToCoverDemand(mockFactory)
        calculateFactories(factories, gameData)

        expect(showExtractedChip(mockFactory, 'LiquidOil')).toBe(false)
      })
      it('should NOT show for an ordinary product', () => {
        expect(showExtractedChip(mockFactory, 'Plastic')).toBe(false)
      })
    })

    // A raw shortage is an ordinary shortage: no chip of its own any more, so these assert the
    // satisfied flag the shortage status reads, and one case pins the status itself.
    describe('raw shortages', () => {
      const isShort = (factory: Factory, partId: string) => !factory.parts[partId].satisfied

      it('should be short of a raw part the factory neither extracts nor imports', () => {
        expect(isShort(mockFactory, 'LiquidOil')).toBe(true)
        expect(getFactoryStatuses(mockFactory)).toContainEqual(expect.objectContaining({
          type: 'partShortage',
          subjects: expect.arrayContaining([{ id: 'LiquidOil', type: 'item' }]),
        }))
      })
      it('should NOT be short once the factory extracts it', () => {
        const mine = newFactory('Copper Mine', 9, 9)
        addProductToFactory(mine, {
          id: 'OreCopper',
          amount: 120,
          recipe: 'Extract_OreCopper',
        })
        calculateFactories([mine], gameData)

        expect(isShort(mine, 'OreCopper')).toBe(false)
      })
      // #431: unpackaging covers the demand, so there is nothing short.
      it('should NOT be short of a raw part fully supplied by unpackaging', () => {
        addUnpackagedOilToCoverDemand(mockFactory)
        calculateFactories(factories, gameData)

        expect(isShort(mockFactory, 'LiquidOil')).toBe(false)
      })
      // The bug this whole change exists to kill: mining or unpackaging SOME of a raw part
      // used to read as fully satisfied, because the chip that would have said otherwise was
      // suppressed by the one saying "extracted".
      it('should be short of a raw part only partially supplied', () => {
        addProductToFactory(mockFactory, {
          id: 'LiquidOil',
          amount: 30,
          recipe: 'UnpackageOil',
        })
        calculateFactories(factories, gameData)

        expect(isShort(mockFactory, 'LiquidOil')).toBe(true)
      })
    })

    describe('showUnpackagedChip', () => {
      it('should show for a raw part supplied by unpackaging', () => {
        addUnpackagedOilToCoverDemand(mockFactory)
        calculateFactories(factories, gameData)

        expect(showUnpackagedChip(mockFactory, 'LiquidOil')).toBe(true)
      })
      it('should NOT show for a raw part supplied from the world', () => {
        expect(showUnpackagedChip(mockFactory, 'LiquidOil')).toBe(false)
      })
      it('should NOT show for a non-raw product', () => {
        expect(showUnpackagedChip(mockFactory, 'Plastic')).toBe(false)
      })
    })

    describe('showRecycledChip', () => {
      it('should show for a byproduct consumed within the same factory', () => {
        // Water byproduct of Aluminum Scrap feeds back into Alumina Solution. #243
        const recycleFactories = create243Scenario().getFactories()
        calculateFactories(recycleFactories, gameData)

        expect(showRecycledChip(recycleFactories[0], 'Water')).toBe(true)
      })
      it('should NOT show for a byproduct that is not consumed internally', () => {
        expect(showRecycledChip(mockFactory, 'PolymerResin')).toBe(false)
      })
      it('should NOT show for a part that is also a primary product', () => {
        // HeavyOilResidue is consumed internally but deliberately produced as a product, which is the Internal chip's job
        expect(showRecycledChip(mockFactory, 'HeavyOilResidue')).toBe(false)
      })
      it('should NOT show for a product only', () => {
        expect(showRecycledChip(mockFactory, 'Plastic')).toBe(false)
      })
      it('should NOT show for a raw part', () => {
        expect(showRecycledChip(mockFactory, 'LiquidOil')).toBe(false)
      })
    })

    describe('showInternalChip', () => {
      it('should show for a product that is used internally', () => {
        expect(showInternalChip(mockFactory, 'HeavyOilResidue')).toBe(true)
      })
      it('should NOT show for a product that is not used internally', () => {
        expect(showInternalChip(mockFactory, 'Plastic')).toBe(false)
      })
      it('should NOT show for a raw part', () => {
        expect(showInternalChip(mockFactory, 'LiquidOil')).toBe(false)
      })
    })
  })

  describe('convertWasteToGeneratorFuel', () => {
    it('should correctly convert nuclear waste to generator fuel rods', () => {
      const recipe = gameData.powerGenerationRecipes.find(recipe => recipe.id === 'GeneratorNuclear_NuclearFuelRod')
      if (!recipe) {
        throw new Error('No recipe found for NuclearWaste')
      }
      const result = convertWasteToGeneratorFuel(recipe, 25)
      expect(result).toBe(0.5)
    })

    it('should correctly convert nuclear waste to generator fuel rods #2', () => {
      const recipe = gameData.powerGenerationRecipes.find(recipe => recipe.id === 'GeneratorNuclear_NuclearFuelRod')
      if (!recipe) {
        throw new Error('No recipe found for NuclearWaste')
      }
      const result = convertWasteToGeneratorFuel(recipe, 1000)
      expect(result).toBe(20)
    })

    it('should properly overproduce slightly to accommodate for a non-fixable scenario with nuclear waste', () => {
      const recipe = gameData.powerGenerationRecipes.find(recipe => recipe.id === 'GeneratorNuclear_NuclearFuelRod')
      if (!recipe) {
        throw new Error('No recipe found for NuclearWaste')
      }
      const result = convertWasteToGeneratorFuel(recipe, 1.667)
      expect(result).toBe(0.034)
    })
  })
})
