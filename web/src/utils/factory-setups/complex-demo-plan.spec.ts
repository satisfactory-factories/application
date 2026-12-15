import { beforeEach, describe, expect, it } from 'vitest'
import { Factory, FactoryPowerChangeType } from '@/interfaces/planner/FactoryInterface'
import { calculateFactories, findFacByName } from '@/utils/factory-management/factory'
import { gameData } from '@/utils/gameData'
import { getPartExportRequests } from '@/utils/factory-management/exports'
import { complexDemoPlan } from '@/utils/factory-setups/complex-demo-plan'
import { getFactoryPowerShards, getFactorySomersloops } from '@/utils/statistics'
import { resolveFactoryIcon } from '@/utils/factory-icons'

let factories: Factory[]
let oilFac: Factory
let copperMineFac: Factory
let copperIngotsFac: Factory
let copperBasicsFac: Factory
let circuitBoardsFac: Factory
let computersFac: Factory
let uraniumFac: Factory
let plutoniumFac: Factory
let alienPowerFac: Factory
let geothermalFac: Factory

// This test file in effect tests most of the functionality we expect from the data.
describe('Complex Demo Plan', () => {
  beforeEach(() => {
    factories = complexDemoPlan().getFactories()
    calculateFactories(factories, gameData)
    oilFac = findFacByName('Oil Processing', factories)
    copperMineFac = findFacByName('Copper Mine', factories)
    copperIngotsFac = findFacByName('Copper Ingots', factories)
    copperBasicsFac = findFacByName('Copper Basics', factories)
    circuitBoardsFac = findFacByName('Circuit Boards', factories)
    computersFac = findFacByName('Computers (end product)', factories)
    uraniumFac = findFacByName('Uranium Power', factories)
    plutoniumFac = findFacByName('Plutonium Processing', factories)
    alienPowerFac = findFacByName('Alien Power', factories)
    geothermalFac = findFacByName('Geothermal Power', factories)
  })

  it('should have factories', () => {
    expect(factories.length).toBeGreaterThan(0)
  })
  it('should have the expected number of factories', () => {
    expect(factories).toHaveLength(14)
  })
  describe('Presentation', () => {
    it('should give every factory an icon the registry knows', () => {
      factories.forEach(factory => {
        expect(factory.icon, `${factory.name} has no icon`).toBeDefined()
        expect(resolveFactoryIcon(factory.icon).kind, `${factory.name}: ${factory.icon}`).not.toBe('default')
      })
    })
    it('should sort its groups below the ungrouped factories, each one contiguous', () => {
      const grouped = factories.filter(factory => factory.group)

      expect(grouped.map(factory => [factory.group?.name, factory.name])).toEqual([
        ['Copper', 'Copper Mine'],
        ['Copper', 'Copper Ingots'],
        ['Copper', 'Copper Basics'],
        ['Power', 'Uranium Mine'],
        ['Power', 'Uranium Power'],
        ['Power', 'Alien Power'],
        ['Power', 'Geothermal Power'],
        ['Power', 'Plutonium Processing'],
      ])
      // The invariant repairFactoryGroups enforces on load; authored the same way so the
      // template does not shuffle the moment it is opened.
      expect(factories.slice(-grouped.length)).toEqual(grouped)
      expect(grouped.map(factory => factory.group!.order)).toEqual([0, 0, 0, 1, 1, 1, 1, 1])
    })

    // Nuclear Waste is a byproduct of Uranium Power, and a byproduct only exists once its
    // factory has been calculated — so a group order that put Plutonium Processing first had
    // its export pruned on the first pass and the waste chain silently disappeared.
    it('should keep the waste chain intact with the producer ahead of the consumer', () => {
      const order = factories.map(factory => factory.name)

      expect(plutoniumFac.inputs.some(input => input.outputPart === 'NuclearWaste')).toBe(true)
      expect(getPartExportRequests(uraniumFac, 'NuclearWaste')).toHaveLength(1)
      expect(order.indexOf('Uranium Power')).toBeLessThan(order.indexOf('Plutonium Processing'))
    })
    it('should number displayOrder as the index into the array', () => {
      factories.forEach((factory, index) => {
        expect(factory.displayOrder, factory.name).toBe(index)
      })
    })
  })
  describe('Portal Hub', () => {
    let portalFac: Factory
    let cellsFac: Factory

    beforeEach(() => {
      portalFac = findFacByName('Portal Hub', factories)
      cellsFac = findFacByName('Singularity Cells', factories)
    })

    it('should be a factory of nothing but custom buildings', () => {
      expect(portalFac.products).toHaveLength(0)
      expect(portalFac.powerProducers).toHaveLength(0)
      expect(portalFac.customBuildings).toHaveLength(1)
      expect(portalFac.customBuildings[0]).toMatchObject({
        building: 'portal',
        amount: 10,
        powerConsumed: 2500,
        ingredients: [{ part: 'SingularityCell', perMin: 20 }],
      })
    })

    it('should draw the portals power and list them as buildings to build', () => {
      expect(portalFac.power.consumed).toBe(2500)
      expect(portalFac.buildingRequirements.portal).toEqual({
        name: 'portal',
        amount: 10,
        powerConsumed: 2500,
      })
    })

    it('should have its Singularity Cell upkeep met by the import', () => {
      expect(portalFac.parts.SingularityCell.amountRequiredBuildings).toBe(20)
      expect(portalFac.parts.SingularityCell.amountSuppliedViaInput).toBe(20)
      expect(portalFac.parts.SingularityCell.satisfied).toBe(true)
      expect(portalFac.hasProblem).toBe(false)
    })

    it('should make the demand reach its supplier as an export request', () => {
      expect(getPartExportRequests(cellsFac, 'SingularityCell')).toHaveLength(1)
      expect(cellsFac.dependencies.metrics.SingularityCell.request).toBe(20)
      expect(cellsFac.dependencies.metrics.SingularityCell.isRequestSatisfied).toBe(true)
    })

    // Deliberate: the cell line is a half-built branch, like Plutonium Processing.
    it('should leave the Singularity Cell factory short of its ingredients', () => {
      expect(cellsFac.products[0].amount).toBe(20)
      expect(cellsFac.parts.DarkMatter.satisfied).toBe(false)
      expect(cellsFac.parts.IronPlate.satisfied).toBe(false)
      expect(cellsFac.parts.Cement.satisfied).toBe(false)
      expect(cellsFac.parts.SpaceElevatorPart_9.satisfied).toBe(false)
      expect(cellsFac.hasProblem).toBe(true)
    })
  })
  describe('Oil Processing', () => {
    it('should have Oil Processing factory configured correctly', () => {
      expect(oilFac.products).toHaveLength(3)
      // The oil comes first so the factory reads in the order it flows: extract, refine, burn.
      expect(oilFac.products[0].id).toBe('LiquidOil')
      expect(oilFac.products[0].amount).toBe(960)
      expect(oilFac.products[0].recipe).toBe('Extract_LiquidOil')
      expect(oilFac.products[1].id).toBe('Plastic')
      expect(oilFac.products[1].amount).toBe(640)
      expect(oilFac.products[2].id).toBe('LiquidFuel')
      expect(oilFac.products[2].amount).toBe(40)
      // toMatchObject: the producer also carries building group state not asserted here
      expect(oilFac.powerProducers[0]).toMatchObject({
        building: 'generatorfuel',
        buildingCount: 2,
        buildingAmount: 2,
        powerProduced: 500,
        powerAmount: 500,
        fuelAmount: 40,
        recipe: 'GeneratorFuel_LiquidFuel',
        byproduct: null,
        displayOrder: 0,
        updated: FactoryPowerChangeType.Power,
        ingredients: [{
          part: 'LiquidFuel',
          perMin: 40,
          mwPerItem: 12.5,
        }],
      })
    })
    it('should have product requirements calculated correctly', () => {
      // Extraction takes no ingredients — the node is the ingredient.
      expect(oilFac.products[0].requirements).toStrictEqual({})
      expect(oilFac.products[1].requirements).toStrictEqual({ LiquidOil: { amount: 960 } })
    })
    it('should have byproducts calculated correctly', () => {
      expect(oilFac.products[1].byProducts).toStrictEqual([{
        id: 'HeavyOilResidue',
        byProductOf: 'Plastic',
        amount: 320,
      }])
    })
    it('should extract its own oil rather than assuming it', () => {
      expect(oilFac.inputs).toHaveLength(0)
      expect(oilFac.rawResources.LiquidOil).toBeUndefined()
    })
    it('should split the extraction across pure and normal nodes', () => {
      const groups = oilFac.products[0].buildingGroups
      expect(groups).toHaveLength(2)
      expect(groups[0]).toMatchObject({ extractorBuilding: 'oilpump', purity: 'pure', buildingCount: 3 })
      expect(groups[1]).toMatchObject({ extractorBuilding: 'oilpump', purity: 'normal', buildingCount: 2 })
      // 3 x 240 + 2 x 120 lands exactly on what the Plastic line drinks.
      expect(oilFac.products[0].amount).toBe(960)
      // Open on load: the purity split is the thing worth seeing.
      expect(oilFac.products[0].buildingGroupsTrayOpen).toBe(true)
    })
    it('should have fluid parts calculated correctly', () => {
      expect(oilFac.parts.LiquidOil).toEqual({
        amountRequired: 960,
        amountRequiredExports: 0,
        amountRequiredProduction: 960,
        amountRequiredPower: 0,
        amountRequiredBuildings: 0,
        amountSupplied: 960,
        amountSuppliedViaInput: 0,
        // Supplied by the extractors, not topped up from nowhere.
        amountSuppliedViaRaw: 0,
        amountSuppliedViaProduction: 960,
        amountRemaining: 0,
        amountRemainingPreSink: 0,
        amountRequiredSink: 0,
        satisfied: true,
        isRaw: true,
        isEndProduct: false,
        isSinkable: false,
        exportable: true,
      })
      expect(oilFac.parts.LiquidFuel).toEqual({
        amountRequired: 40,
        amountRequiredExports: 0,
        amountRequiredProduction: 0,
        amountRequiredPower: 40,
        amountRequiredBuildings: 0,
        amountSupplied: 40,
        amountSuppliedViaInput: 0,
        amountSuppliedViaProduction: 40,
        amountSuppliedViaRaw: 0,
        amountRemaining: 0,
        amountRemainingPreSink: 0,
        amountRequiredSink: 0,
        satisfied: true,
        isRaw: false,
        isEndProduct: false,
        isSinkable: false,
        exportable: true,
      })
      expect(oilFac.parts.HeavyOilResidue).toEqual({
        amountRequired: 60,
        amountRequiredExports: 0,
        amountRequiredProduction: 60,
        amountRequiredPower: 0,
        amountRequiredBuildings: 0,
        amountSupplied: 320,
        amountSuppliedViaInput: 0,
        amountSuppliedViaProduction: 320,
        amountSuppliedViaRaw: 0,
        amountRemaining: 260,
        amountRemainingPreSink: 260,
        amountRequiredSink: 0,
        satisfied: true,
        isRaw: false,
        isEndProduct: false,
        isSinkable: false,
        exportable: true,
      })
    })
    it('should have solid parts calculated correctly', () => {
      expect(oilFac.parts.Plastic).toEqual({
        amountRequired: 640,
        amountRequiredExports: 640,
        amountRequiredProduction: 0,
        amountRequiredPower: 0,
        amountRequiredBuildings: 0,
        amountSupplied: 640,
        amountSuppliedViaInput: 0,
        amountSuppliedViaProduction: 640,
        amountSuppliedViaRaw: 0,
        amountRemaining: 0,
        amountRemainingPreSink: 0,
        amountRequiredSink: 0,
        satisfied: true,
        isRaw: false,
        isEndProduct: false,
        isSinkable: true,
        exportable: true,
      })
    })
    it('should have satisfaction calculated correctly', () => {
      expect(oilFac.requirementsSatisfied).toBe(true)
      expect(oilFac.usingRawResourcesOnly).toBe(false)
      expect(oilFac.hasProblem).toBe(false)
    })
    it('should have dependencies calculated correctly', () => {
      expect(Object.keys(oilFac.dependencies.requests)).toHaveLength(2)
      expect(oilFac.dependencies.metrics.Plastic.request).toBe(640) // Comes from 2 requests
    })
    it('should have the correct dependencies and metrics', () => {
      const requests = getPartExportRequests(oilFac, 'Plastic')
      const expectedFactoryIds = [computersFac.id, circuitBoardsFac.id]
      let found = 0
      let productAmount = 0

      requests.forEach(request => {
        if (expectedFactoryIds.includes(request.requestingFactoryId)) {
          found++
          productAmount += request.amount
        }
      })

      expect(found).toBe(expectedFactoryIds.length)
      expect(productAmount).toBe(oilFac.dependencies.metrics.Plastic.request)
    })

    it('should have the correct amount of power calculated', () => {
      // 24 refineries @ 100% (720) + 4 @ 200% (2^1.321928 = 2.5x power, 300) + 1 fuel refinery (30)
      // + 5 Oil Extractors @ 40 MW (200). Purity does not change the draw, only the yield.
      expect(oilFac.power.consumed).toBe(1250)
    })

    it('should have the correct number of buildings calculated along with their power', () => {
      expect(oilFac.buildingRequirements).toStrictEqual({
        generatorfuel: {
          amount: 2,
          name: 'generatorfuel',
          powerProduced: 500,
        },
        oilpump: {
          amount: 5,
          name: 'oilpump',
          powerConsumed: 200,
        },
        oilrefinery: {
          // 24 + 4 overclocked for Plastic, plus 1 for Residual Fuel. powerConsumed here is
          // the 100%-clock equivalent; the overclock-aware figure lives on factory.power.
          amount: 29,
          name: 'oilrefinery',
          powerConsumed: 990,
        },
      })
    })
  })

  describe('Copper Ingots', () => {
    it('should have Copper Ingots factory configured correctly', () => {
      expect(copperIngotsFac.products).toHaveLength(1)
      expect(copperIngotsFac.products[0].id).toBe('CopperIngot')
      expect(copperIngotsFac.products[0].amount).toBe(520)

      // Its ore is mined by the Copper Mine now, not assumed.
      expect(copperIngotsFac.inputs).toHaveLength(1)
      expect(copperIngotsFac.inputs[0].outputPart).toBe('OreCopper')
      expect(copperIngotsFac.inputs[0].amount).toBe(520)
      expect(copperIngotsFac.rawResources.OreCopper).toBeUndefined()

      // Dependencies
      expect(copperIngotsFac.dependencies.metrics.CopperIngot).toStrictEqual({
        part: 'CopperIngot',
        supply: 520,
        request: 480,
        difference: 40,
        isRequestSatisfied: true,
      })
    })
  })

  describe('Copper Mine', () => {
    it('should mine its ore rather than assume it, and open with the groups showing', () => {
      expect(copperMineFac.displayOrder).toBe(6) // Head of the Copper group, where the chain starts
      // Its own extractors are what supply it, so what shows here is the gap between what it digs
      // and what it has promised away - a real shortfall to act on, not the old free ore.
      expect(copperMineFac.rawResources.OreCopper).toMatchObject({ id: 'OreCopper', amount: 160 })

      const ore = copperMineFac.products[0]
      expect(ore.id).toBe('OreCopper')
      expect(ore.recipe).toBe('Extract_OreCopper')
      expect(ore.buildingGroupsTrayOpen).toBe(true)
      expect(ore.buildingGroups).toHaveLength(2)
      expect(ore.buildingGroups[0]).toMatchObject({ extractorBuilding: 'minermk3', purity: 'normal', buildingCount: 1 })
      expect(ore.buildingGroups[1]).toMatchObject({ extractorBuilding: 'minermk1', purity: 'pure', buildingCount: 1 })
      // 240 on a normal node plus 120 from a Mk.1 on a pure one: deliberately 160 short of
      // the 520 the smelters ask for, so the plan opens with an export shortage to look at.
      expect(ore.amount).toBe(360)
    })

    it('should be unable to meet what Copper Ingots asks of it', () => {
      expect(copperMineFac.dependencies.metrics.OreCopper).toStrictEqual({
        part: 'OreCopper',
        supply: 360,
        request: 520,
        difference: -160,
        isRequestSatisfied: false,
      })
      expect(copperMineFac.hasProblem).toBe(true)
    })
  })

  describe('Copper Basics', () => {
    it('should have Copper Basics factory configured correctly', () => {
      expect(copperBasicsFac.products).toHaveLength(3)
      expect(copperBasicsFac.products[0].id).toBe('Wire')
      expect(copperBasicsFac.products[0].amount).toBe(400)
      expect(copperBasicsFac.products[1].id).toBe('Cable')
      expect(copperBasicsFac.products[1].amount).toBe(200)
      expect(copperBasicsFac.products[2].id).toBe('CopperSheet')
      expect(copperBasicsFac.products[2].amount).toBe(160)

      // Inputs
      expect(copperBasicsFac.inputs).toHaveLength(1)
      expect(copperBasicsFac.inputs[0].factoryId).toBe(copperIngotsFac.id)
      expect(copperBasicsFac.inputs[0].outputPart).toBe('CopperIngot')
      expect(copperBasicsFac.inputs[0].amount).toBe(480) // Deliberate shortage: it needs 520

      // Dependencies
      expect(copperBasicsFac.dependencies.metrics.Cable).toStrictEqual({
        part: 'Cable',
        request: 160,
        supply: 200,
        difference: 40,
        isRequestSatisfied: true,
      })
    })
  })

  describe('Circuit Boards', () => {
    it('should have Circuit Boards factory configured correctly', () => {
      expect(circuitBoardsFac.products).toHaveLength(1)
      expect(circuitBoardsFac.products[0].id).toBe('CircuitBoard')
      expect(circuitBoardsFac.products[0].amount).toBe(80)

      expect(circuitBoardsFac.inputs).toHaveLength(2)
      expect(circuitBoardsFac.inputs[0].outputPart).toBe('CopperSheet')
      expect(circuitBoardsFac.inputs[0].amount).toBe(160)
      expect(circuitBoardsFac.inputs[1].outputPart).toBe('Plastic')
      expect(circuitBoardsFac.inputs[1].amount).toBe(320)

      // Dependencies
      expect(circuitBoardsFac.dependencies.metrics.CircuitBoard).toStrictEqual({
        part: 'CircuitBoard',
        request: 80,
        supply: 80,
        difference: 0,
        isRequestSatisfied: true,
      })
    })
  })

  describe('Computers', () => {
    it('should have Computers factory configured correctly', () => {
      expect(computersFac.products).toHaveLength(1)
      expect(computersFac.products[0].id).toBe('Computer')
      expect(computersFac.products[0].amount).toBe(20)

      expect(computersFac.inputs).toHaveLength(3)
      expect(computersFac.inputs[0].outputPart).toBe('Plastic')
      expect(computersFac.inputs[0].amount).toBe(320)
      expect(computersFac.inputs[1].outputPart).toBe('Cable')
      expect(computersFac.inputs[1].amount).toBe(160)
      expect(computersFac.inputs[2].outputPart).toBe('CircuitBoard')
      expect(computersFac.inputs[2].amount).toBe(80)

      // Dependencies
      expect(computersFac.dependencies.metrics).toStrictEqual({}) // No dependants
    })
  })

  describe('Uranium Power', () => {
    it('should have Uranium Power factory configured correctly', () => {
      expect(uraniumFac.products).toHaveLength(7)
      // The ore it digs for itself comes first, so the factory reads in the order it flows.
      expect(uraniumFac.products[0].id).toBe('OreUranium')
      expect(uraniumFac.products[0].amount).toBe(120)
      expect(uraniumFac.products[0].recipe).toBe('Extract_OreUranium')
      expect(uraniumFac.products[1].id).toBe('Cement')
      expect(uraniumFac.products[1].amount).toBe(60)
      expect(uraniumFac.products[2].id).toBe('SulfuricAcid')
      expect(uraniumFac.products[2].amount).toBe(160)
      expect(uraniumFac.products[3].id).toBe('ElectromagneticControlRod')
      expect(uraniumFac.products[3].amount).toBe(10)
      expect(uraniumFac.products[4].id).toBe('NuclearFuelRod')
      expect(uraniumFac.products[4].amount).toBe(2)
      expect(uraniumFac.products[5].id).toBe('UraniumCell')
      expect(uraniumFac.products[5].amount).toBe(100)

      expect(uraniumFac.powerProducers).toHaveLength(1)
      // toMatchObject: the producer also carries building group state not asserted here
      expect(uraniumFac.powerProducers[0]).toMatchObject({
        building: 'generatornuclear',
        buildingCount: 10,
        buildingAmount: 10,
        powerProduced: 25000,
        powerAmount: 25000,
        fuelAmount: 2,
        recipe: 'GeneratorNuclear_NuclearFuelRod',
        displayOrder: 0,
        byproduct: {
          part: 'NuclearWaste',
          amount: 100,
        },
        updated: FactoryPowerChangeType.Power,
        ingredients: [{
          part: 'NuclearFuelRod',
          perMin: 2,
          mwPerItem: 12500,
        }, {
          part: 'Water',
          perMin: 2400,
          supplementalRatio: 0.096,
        }],
      })
    })

    it('should have part data calculated correctly', () => {
      expect(Object.keys(uraniumFac.parts)).toHaveLength(13)
      expect(uraniumFac.parts.Cement).toEqual({
        amountRequired: 60,
        amountRequiredExports: 0,
        amountRequiredProduction: 60,
        amountRequiredPower: 0,
        amountRequiredBuildings: 0,
        amountSupplied: 60,
        amountSuppliedViaInput: 0,
        amountSuppliedViaProduction: 60,
        amountSuppliedViaRaw: 0,
        amountRemaining: 0,
        amountRemainingPreSink: 0,
        amountRequiredSink: 0,
        satisfied: true,
        isRaw: false,
        isEndProduct: false,
        isSinkable: true,
        exportable: true,
      })
      // Imported from the Raw Materials Mine rather than assumed out of thin air.
      expect(uraniumFac.parts.Stone).toEqual({
        amountRequired: 180,
        amountRequiredExports: 0,
        amountRequiredProduction: 180,
        amountRequiredPower: 0,
        amountRequiredBuildings: 0,
        amountSupplied: 180,
        amountSuppliedViaInput: 180,
        amountSuppliedViaProduction: 0,
        amountSuppliedViaRaw: 0,
        amountRemaining: 0,
        amountRemainingPreSink: 0,
        amountRequiredSink: 0,
        satisfied: true,
        isRaw: true,
        isEndProduct: false,
        isSinkable: true,
        exportable: true,
      })
      expect(uraniumFac.parts.SulfuricAcid).toEqual({
        amountRequired: 160,
        amountRequiredExports: 0,
        amountRequiredProduction: 160,
        amountRequiredPower: 0,
        amountRequiredBuildings: 0,
        amountSupplied: 200,
        amountSuppliedViaInput: 0,
        amountSuppliedViaProduction: 200,
        amountSuppliedViaRaw: 0,
        amountRemaining: 40,
        amountRemainingPreSink: 40,
        amountRequiredSink: 0,
        satisfied: true,
        isRaw: false,
        isEndProduct: false,
        isSinkable: false,
        exportable: true,
      })
      expect(uraniumFac.parts.Sulfur).toEqual({
        amountRequired: 160,
        amountRequiredExports: 0,
        amountRequiredProduction: 160,
        amountRequiredPower: 0,
        amountRequiredBuildings: 0,
        amountSupplied: 160,
        amountSuppliedViaInput: 160,
        amountSuppliedViaProduction: 0,
        amountSuppliedViaRaw: 0,
        amountRemaining: 0,
        amountRemainingPreSink: 0,
        amountRequiredSink: 0,
        satisfied: true,
        isRaw: true,
        isEndProduct: false,
        isSinkable: true,
        exportable: true,
      })
      // Pumped on site: 22 Water Extractors, over-producing 80/min because 2560 isn't a multiple
      // of the 120/min a pump gives.
      expect(uraniumFac.parts.Water).toEqual({
        amountRequired: 2560,
        amountRequiredExports: 0,
        amountRequiredProduction: 160,
        amountRequiredPower: 2400,
        amountRequiredBuildings: 0,
        amountSupplied: 2640,
        amountSuppliedViaInput: 0,
        amountSuppliedViaProduction: 2640,
        amountSuppliedViaRaw: 0,
        amountRemaining: 80,
        amountRemainingPreSink: 80,
        amountRequiredSink: 0,
        satisfied: true,
        isRaw: true,
        isEndProduct: false,
        isSinkable: false,
        exportable: true,
      })
      expect(uraniumFac.parts.ElectromagneticControlRod).toEqual({
        amountRequired: 10,
        amountRequiredExports: 0,
        amountRequiredProduction: 10,
        amountRequiredPower: 0,
        amountRequiredBuildings: 0,
        amountSupplied: 10,
        amountSuppliedViaInput: 0,
        amountSuppliedViaProduction: 10,
        amountSuppliedViaRaw: 0,
        amountRemaining: 0,
        amountRemainingPreSink: 0,
        amountRequiredSink: 0,
        satisfied: true,
        isRaw: false,
        isEndProduct: false,
        isSinkable: true,
        exportable: true,
      })
      expect(uraniumFac.parts.Stator).toEqual({
        amountRequired: 15,
        amountRequiredExports: 0,
        amountRequiredProduction: 15,
        amountRequiredPower: 0,
        amountRequiredBuildings: 0,
        amountSupplied: 0,
        amountSuppliedViaInput: 0,
        amountSuppliedViaProduction: 0,
        amountSuppliedViaRaw: 0,
        amountRemaining: -15,
        amountRemainingPreSink: -15,
        amountRequiredSink: 0,
        satisfied: false,
        isRaw: false,
        isEndProduct: false,
        isSinkable: true,
        exportable: false,
      })
      expect(uraniumFac.parts.CircuitBoardHighSpeed).toEqual({
        amountRequired: 10,
        amountRequiredExports: 0,
        amountRequiredProduction: 10,
        amountRequiredPower: 0,
        amountRequiredBuildings: 0,
        amountSupplied: 0,
        amountSuppliedViaInput: 0,
        amountSuppliedViaProduction: 0,
        amountSuppliedViaRaw: 0,
        amountRemaining: -10,
        amountRemainingPreSink: -10,
        amountRequiredSink: 0,
        satisfied: false,
        isRaw: false,
        isEndProduct: false,
        isSinkable: true,
        exportable: false,
      })
      expect(uraniumFac.parts.NuclearFuelRod).toEqual({
        amountRequired: 2,
        amountRequiredExports: 0,
        amountRequiredProduction: 0,
        amountRequiredPower: 2,
        amountRequiredBuildings: 0,
        amountSupplied: 2,
        amountSuppliedViaInput: 0,
        amountSuppliedViaProduction: 2,
        amountSuppliedViaRaw: 0,
        amountRemaining: 0,
        amountRemainingPreSink: 0,
        amountRequiredSink: 0,
        satisfied: true,
        isRaw: false,
        isEndProduct: false,
        isSinkable: true,
        exportable: true,
      })
      expect(uraniumFac.parts.UraniumCell).toEqual({
        amountRequired: 100,
        amountRequiredExports: 0,
        amountRequiredProduction: 100,
        amountRequiredPower: 0,
        amountRequiredBuildings: 0,
        amountSupplied: 100,
        amountSuppliedViaInput: 0,
        amountSuppliedViaProduction: 100,
        amountSuppliedViaRaw: 0,
        amountRemaining: 0,
        amountRemainingPreSink: 0,
        amountRequiredSink: 0,
        satisfied: true,
        isRaw: false,
        isEndProduct: false,
        isSinkable: true,
        exportable: true,
      })
      expect(uraniumFac.parts.SteelPlateReinforced).toEqual({
        amountRequired: 6,
        amountRequiredExports: 0,
        amountRequiredProduction: 6,
        amountRequiredPower: 0,
        amountRequiredBuildings: 0,
        amountSupplied: 0,
        amountSuppliedViaInput: 0,
        amountSuppliedViaProduction: 0,
        amountSuppliedViaRaw: 0,
        amountRemaining: -6,
        amountRemainingPreSink: -6,
        amountRequiredSink: 0,
        satisfied: false,
        isRaw: false,
        isEndProduct: false,
        isSinkable: true,
        exportable: false,
      })
      expect(uraniumFac.parts.OreUranium).toEqual({
        amountRequired: 200,
        amountRequiredExports: 0,
        amountRequiredProduction: 200,
        amountRequiredPower: 0,
        amountRequiredBuildings: 0,
        amountSupplied: 240,
        amountSuppliedViaInput: 120,
        amountSuppliedViaProduction: 120,
        amountSuppliedViaRaw: 0,
        amountRemaining: 40,
        amountRemainingPreSink: 40,
        amountRequiredSink: 0,
        satisfied: true,
        isRaw: true,
        isEndProduct: false,
        isSinkable: true,
        exportable: true,
      })
      expect(uraniumFac.parts.NuclearWaste).toEqual({
        amountRequired: 100,
        amountRequiredExports: 100,
        amountRequiredProduction: 0,
        amountRequiredPower: 0,
        amountRequiredBuildings: 0,
        amountSupplied: 100,
        amountSuppliedViaInput: 0,
        amountSuppliedViaProduction: 100,
        amountSuppliedViaRaw: 0,
        amountRemaining: 0,
        amountRemainingPreSink: 0,
        amountRequiredSink: 0,
        satisfied: true,
        isRaw: false,
        isEndProduct: false,
        isSinkable: false,
        exportable: true,
      })
    })

    it('should have dependency metrics calculated correctly', () => {
      expect(uraniumFac.dependencies.metrics.NuclearWaste).toEqual({
        part: 'NuclearWaste',
        request: 100,
        supply: 100,
        difference: 0,
        isRequestSatisfied: true,
      })
    })
  })

  describe('Plutonium Processing', () => {
    it('should have Plutonium Processing factory configured correctly', () => {
      expect(plutoniumFac.products).toHaveLength(1)
      expect(plutoniumFac.products[0].id).toBe('NonFissibleUranium')
      expect(plutoniumFac.products[0].amount).toBe(33.333)
      expect(plutoniumFac.inputs).toHaveLength(1)
      expect(plutoniumFac.inputs[0].outputPart).toBe('NuclearWaste')
      expect(plutoniumFac.inputs[0].amount).toBe(100)
    })

    it('should have correct part metrics', () => {
      expect(plutoniumFac.parts.NonFissibleUranium).toEqual({
        amountRequired: 0,
        amountRequiredExports: 0,
        amountRequiredProduction: 0,
        amountRequiredPower: 0,
        amountRequiredBuildings: 0,
        amountSupplied: 33.333,
        amountSuppliedViaInput: 0,
        amountSuppliedViaProduction: 33.333,
        amountSuppliedViaRaw: 0,
        amountRemaining: 33.333,
        amountRemainingPreSink: 33.333,
        amountRequiredSink: 0,
        satisfied: true,
        isRaw: false,
        isEndProduct: false,
        isSinkable: false,
        exportable: true,
      })
      expect(plutoniumFac.parts.NuclearWaste).toEqual({
        amountRequired: 25,
        amountRequiredExports: 0,
        amountRequiredProduction: 25,
        amountRequiredPower: 0,
        amountRequiredBuildings: 0,
        amountSupplied: 100,
        amountSuppliedViaInput: 100,
        amountSuppliedViaProduction: 0,
        amountSuppliedViaRaw: 0,
        amountRemaining: 75,
        amountRemainingPreSink: 75,
        amountRequiredSink: 0,
        satisfied: true,
        isRaw: false,
        isEndProduct: false,
        isSinkable: false,
        exportable: true,
      })
      expect(plutoniumFac.parts.Silica).toEqual({
        amountRequired: 16.667,
        amountRequiredExports: 0,
        amountRequiredProduction: 16.667,
        amountRequiredPower: 0,
        amountRequiredBuildings: 0,
        amountSupplied: 0,
        amountSuppliedViaInput: 0,
        amountSuppliedViaProduction: 0,
        amountSuppliedViaRaw: 0,
        amountRemaining: -16.667,
        amountRemainingPreSink: -16.667,
        amountRequiredSink: 0,
        satisfied: false,
        isRaw: false,
        isEndProduct: false,
        isSinkable: true,
        exportable: false,
      })
      expect(plutoniumFac.parts.NitricAcid).toEqual({
        amountRequired: 10,
        amountRequiredExports: 0,
        amountRequiredProduction: 10,
        amountRequiredPower: 0,
        amountRequiredBuildings: 0,
        amountSupplied: 0,
        amountSuppliedViaInput: 0,
        amountSuppliedViaRaw: 0,
        amountSuppliedViaProduction: 0,
        amountRemaining: -10,
        amountRemainingPreSink: -10,
        amountRequiredSink: 0,
        satisfied: false,
        isRaw: false,
        isEndProduct: false,
        isSinkable: false,
        exportable: false,
      })
      expect(plutoniumFac.parts.SulfuricAcid).toEqual({
        amountRequired: 10,
        amountRequiredExports: 0,
        amountRequiredProduction: 10,
        amountRequiredPower: 0,
        amountRequiredBuildings: 0,
        amountSupplied: 0,
        amountSuppliedViaInput: 0,
        amountSuppliedViaRaw: 0,
        amountSuppliedViaProduction: 0,
        amountRemaining: -10,
        amountRemainingPreSink: -10,
        amountRequiredSink: 0,
        satisfied: false,
        isRaw: false,
        isEndProduct: false,
        isSinkable: false,
        exportable: false,
      })
      expect(plutoniumFac.parts.Water).toEqual({
        amountRequired: 0,
        amountRequiredExports: 0,
        amountRequiredProduction: 0,
        amountRequiredPower: 0,
        amountRequiredBuildings: 0,
        amountSupplied: 10,
        amountSuppliedViaInput: 0,
        amountSuppliedViaRaw: 0,
        amountSuppliedViaProduction: 10,
        amountRemaining: 10,
        amountRemainingPreSink: 10,
        amountRequiredSink: 0,
        satisfied: true,
        isRaw: true,
        isEndProduct: false,
        isSinkable: false,
        exportable: true,
      })
    })
  })

  describe('Alien Power', () => {
    it('should have three augmenters producing 500 MW each', () => {
      expect(alienPowerFac.powerProducers).toHaveLength(1)
      expect(alienPowerFac.powerProducers[0]).toMatchObject({
        building: 'alienpoweraugmenter',
        buildingCount: 3,
        buildingAmount: 3,
        powerProduced: 1500,
        recipe: 'AlienPowerAugmenter',
      })
      expect(alienPowerFac.power.produced).toBe(1500)
    })

    it('should boost the grid by 30% for the two fueled augmenters and 10% for the dry one', () => {
      expect(alienPowerFac.power.boostFueledBuildings).toBe(2)
      expect(alienPowerFac.power.boostUnfueledBuildings).toBe(1)
      expect(alienPowerFac.power.boostPercent).toBe(0.7) // 2 x 30% + 1 x 10%
    })

    it('should demand matrixes for the fueled augmenters, creating a deliberate shortage', () => {
      expect(alienPowerFac.powerProducers[0].ingredients).toEqual([{ part: 'AlienPowerFuel', perMin: 10 }])
      expect(alienPowerFac.parts.AlienPowerFuel.amountRequiredPower).toBe(10)
      expect(alienPowerFac.parts.AlienPowerFuel.satisfied).toBe(false)
    })

    it('should cost 10 Somersloops per augmenter and no Power Shards', () => {
      expect(getFactorySomersloops(alienPowerFac)).toBe(30) // 3 buildings x 10 to construct
      expect(getFactoryPowerShards(alienPowerFac)).toBe(0) // Augmenters cannot be overclocked
    })
  })

  describe('overclocking', () => {
    it('should keep the Plastic line split of 24 @ 100% and 4 @ 200%, costing 8 shards', () => {
      const plastic = oilFac.products[1]
      expect(plastic.buildingGroups).toHaveLength(2)
      expect(plastic.buildingGroups[0]).toMatchObject({ buildingCount: 24, overclockPercent: 100 })
      expect(plastic.buildingGroups[1]).toMatchObject({ buildingCount: 4, overclockPercent: 200 })
      expect(plastic.amount).toBe(640) // 24 + 4x2 = 32 effective buildings x 20/min
      expect(getFactoryPowerShards(oilFac)).toBe(8) // 4 buildings x 2 shards at 200%
    })

    it('should run the Copper Sheet line at 200%, costing 16 shards', () => {
      const sheets = copperBasicsFac.products[2]
      expect(sheets.buildingGroups).toHaveLength(1)
      expect(sheets.buildingGroups[0]).toMatchObject({ buildingCount: 8, overclockPercent: 200 })
      expect(sheets.amount).toBe(160) // 8 x 2 = 16 effective buildings x 10/min
      expect(getFactoryPowerShards(copperBasicsFac)).toBe(16)
    })
  })

  describe('Geothermal Power', () => {
    it('should have one producer per geyser purity', () => {
      expect(geothermalFac.powerProducers).toHaveLength(3)
      expect(geothermalFac.powerProducers[0]).toMatchObject({
        building: 'geothermalgenerator',
        buildingCount: 4,
        powerProduced: 400,
        recipe: 'GeneratorGeoThermal_Impure',
      })
      expect(geothermalFac.powerProducers[1]).toMatchObject({
        buildingCount: 3,
        powerProduced: 600,
        recipe: 'GeneratorGeoThermal_Normal',
      })
      expect(geothermalFac.powerProducers[2]).toMatchObject({
        buildingCount: 2,
        powerProduced: 800,
        recipe: 'GeneratorGeoThermal_Pure',
      })
    })

    it('should produce 1800 MW average with the 0.5x-1.5x oscillation range', () => {
      expect(geothermalFac.power.produced).toBe(1800)
      expect(geothermalFac.power.producedMin).toBe(900)
      expect(geothermalFac.power.producedMax).toBe(2700)
    })
  })

  // The browser loads plans with origin 'recalculate' (building groups sacrosanct). The raw
  // template's fuel generators are defined by power amount only, so their default building
  // groups start with 0 buildings — the degenerate-group healing must rebuild them from the
  // producer instead of syncing the producer's generation down to 0.
  describe('recalculate origin (browser load path)', () => {
    it('should keep all generation when recalculated with sacrosanct groups', () => {
      const freshFactories = complexDemoPlan().getFactories()
      calculateFactories(freshFactories, gameData, { origin: 'recalculate' })

      expect(findFacByName('Oil Processing', freshFactories).power.produced).toBe(500)
      expect(findFacByName('Uranium Power', freshFactories).power.produced).toBe(25000)
      const alien = findFacByName('Alien Power', freshFactories)
      expect(alien.power.produced).toBe(1500)
      // 70% boost of the whole grid's base generation (500 + 25,000 + 1,500 + 1,800 = 28,800 MW)
      expect(alien.power.boostMw).toBe(20160)
    })
  })
})
