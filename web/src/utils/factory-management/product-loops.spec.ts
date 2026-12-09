import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Factory } from '@/interfaces/planner/FactoryInterface'
import { calculateFactories, newFactory } from '@/utils/factory-management/factory'
import { addProductToFactory, fixProduct, fixProductTarget, shouldShowFix } from '@/utils/factory-management/products'
import { addInputToFactory } from '@/utils/factory-management/inputs'
import { getProductLoop, loopChainPartners, solveProductLoop } from '@/utils/factory-management/product-loops'
import { gameData } from '@/utils/gameData'

vi.mock('@/utils/eventBus', () => ({
  default: {
    emit: vi.fn(),
    on: vi.fn(),
  },
}))

// Recycled Plastic: 30 Rubber + 30 Fuel -> 60 Plastic. Recycled Rubber: 30 Plastic + 30 Fuel ->
// 60 Rubber. Each eats half its own output of the other, so N/min of each net takes 2N of each.
const addRing = (factory: Factory, plastic: number, rubber: number) => {
  addProductToFactory(factory, { id: 'Plastic', amount: plastic, recipe: 'Alternate_Plastic_1' })
  addProductToFactory(factory, { id: 'Rubber', amount: rubber, recipe: 'Alternate_RecycledRubber' })
}

describe('product loops', () => {
  let loop: Factory
  let consumer: Factory

  beforeEach(() => {
    loop = newFactory('Plastic & Rubber loop')
    consumer = newFactory('Consumer')
  })

  const recalc = () => calculateFactories([loop, consumer], gameData)

  describe('getProductLoop', () => {
    it('finds both lines of the recycled ring', () => {
      addRing(loop, 120, 120)
      addProductToFactory(loop, { id: 'LiquidFuel', amount: 240, recipe: 'ResidualFuel' })
      recalc()

      expect(getProductLoop(loop, loop.products[0]).map(p => p.recipe)).toEqual([
        'Alternate_Plastic_1',
        'Alternate_RecycledRubber',
      ])
      // Fuel feeds the ring but nothing in the ring feeds the fuel, so it is not part of it.
      expect(getProductLoop(loop, loop.products[2])).toEqual([])
    })

    it('finds nothing in an ordinary chain', () => {
      addProductToFactory(loop, { id: 'IronIngot', amount: 60, recipe: 'IngotIron' })
      addProductToFactory(loop, { id: 'IronPlate', amount: 40, recipe: 'IronPlate' })
      recalc()

      expect(getProductLoop(loop, loop.products[0])).toEqual([])
      expect(getProductLoop(loop, loop.products[1])).toEqual([])
      expect(solveProductLoop(loop, loop.products[1])).toBeNull()
    })
  })

  describe('Satisfy', () => {
    beforeEach(() => {
      addRing(loop, 120, 120)
      addInputToFactory(consumer, { factoryId: loop.id, outputPart: 'Plastic', amount: 120 })
      addInputToFactory(consumer, { factoryId: loop.id, outputPart: 'Rubber', amount: 120 })
      recalc()
    })

    it('names the answer for the whole ring, not one line', () => {
      expect(shouldShowFix(loop.products[0], loop)).toBe('deficit')
      // Satisfying the Plastic line alone would have said 180.
      expect(fixProductTarget(loop.products[0], loop)).toBe(240)
      expect(fixProductTarget(loop.products[1], loop)).toBe(240)
    })

    it('names the other line the press will change', () => {
      expect(loopChainPartners(loop, loop.products[0]).map(({ line, amount }) => [line.id, amount])).toEqual([['Rubber', 240]])
    })

    it('balances the ring in one press', () => {
      fixProduct(loop.products[0], loop)
      recalc()

      expect(loop.products.map(p => p.amount)).toEqual([240, 240])
      expect(loop.parts.Plastic.satisfied).toBe(true)
      expect(loop.parts.Rubber.satisfied).toBe(true)
      expect(shouldShowFix(loop.products[0], loop)).toBeNull()
      expect(shouldShowFix(loop.products[1], loop)).toBeNull()
      expect(loopChainPartners(loop, loop.products[0])).toEqual([])
    })

    it('balances unequal outputs', () => {
      consumer.inputs[1].amount = 30
      recalc()

      fixProduct(loop.products[1], loop)
      recalc()

      // P - R/2 = 120 and R - P/2 = 30 give P = 180, R = 120.
      expect(loop.products.map(p => p.amount)).toEqual([180, 120])
      expect(loop.parts.Plastic.amountRemaining).toBe(0)
      expect(loop.parts.Rubber.amountRemaining).toBe(0)
    })

    it('leaves a second line of the same item alone', () => {
      addProductToFactory(loop, { id: 'Rubber', amount: 20, recipe: 'ResidualRubber' })
      recalc()

      fixProduct(loop.products[0], loop)
      recalc()

      expect(loop.products[2].amount).toBe(20)
      // Within the thousandth that three-decimal-place quantities can land off by.
      expect(loop.parts.Plastic.satisfied).toBe(true)
      expect(loop.parts.Rubber.satisfied).toBe(true)
      expect(loop.products.map(p => shouldShowFix(p, loop))).toEqual([null, null, null])
    })
  })

  describe('Trim', () => {
    it('is not offered when nothing outside the ring asks for its output', () => {
      addRing(loop, 240, 240)
      recalc()

      expect(loop.parts.Plastic.amountRemaining).toBe(120)
      expect(shouldShowFix(loop.products[0], loop)).toBeNull()
      expect(shouldShowFix(loop.products[1], loop)).toBeNull()
    })

    it('trims the ring down to what is asked for outside it', () => {
      addRing(loop, 240, 240)
      addInputToFactory(consumer, { factoryId: loop.id, outputPart: 'Plastic', amount: 60 })
      addInputToFactory(consumer, { factoryId: loop.id, outputPart: 'Rubber', amount: 60 })
      recalc()

      expect(shouldShowFix(loop.products[0], loop)).toBe('surplus')
      expect(fixProductTarget(loop.products[0], loop)).toBe(120)

      fixProduct(loop.products[0], loop)
      recalc()

      expect(loop.products.map(p => p.amount)).toEqual([120, 120])
      expect(loop.parts.Plastic.amountRemaining).toBe(0)
      expect(loop.parts.Rubber.amountRemaining).toBe(0)
    })
  })

  describe('shouldShowFix tolerance', () => {
    it('offers nothing for a float-rounding gap', () => {
      addProductToFactory(loop, { id: 'IronIngot', amount: 60, recipe: 'IngotIron' })
      addProductToFactory(loop, { id: 'IronPlate', amount: 40, recipe: 'IronPlate' })
      recalc()

      loop.parts.IronIngot.amountRemaining = -2.842170943040401e-14
      expect(shouldShowFix(loop.products[0], loop)).toBeNull()
      loop.parts.IronIngot.amountRemaining = 2.842170943040401e-14
      expect(shouldShowFix(loop.products[0], loop)).toBeNull()
    })
  })
})
