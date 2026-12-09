// Product lines that feed each other in a ring — Recycled Plastic eating Rubber while Recycled
// Rubber eats Plastic — cannot be balanced one line at a time. Satisfying one line moves the
// demand on the other, so pressing Satisfy on each in turn only ever closes about three quarters
// of the gap and the factory never goes green. Trimming them in turn walks both lines towards
// zero. This module finds those rings and solves every line in one go.
import { Factory, FactoryItem } from '@/interfaces/planner/FactoryInterface'

// What one line puts into (positive) or takes out of (negative) a part, per 1/min of its Qty.
// Read off the line's own calculated requirements and byproducts rather than the recipe, so a
// Somersloop's ingredient discount is already in it.
const netPerUnit = (line: FactoryItem, part: string): number => {
  if (!line.amount) {
    return 0
  }
  let net = line.id === part ? 1 : 0
  const byProduct = line.byProducts?.find(bp => bp.id === part)
  if (byProduct) {
    net += byProduct.amount / line.amount
  }
  const requirement = line.requirements?.[part]
  if (requirement) {
    net -= requirement.amount / line.amount
  }
  return net
}

// Does `from`'s output (product or byproduct) go into `to`?
const feeds = (from: FactoryItem, to: FactoryItem): boolean => {
  if (!to.requirements) {
    return false
  }
  if (from.id && to.requirements[from.id]) {
    return true
  }
  return (from.byProducts ?? []).some(bp => !!to.requirements[bp.id])
}

/**
 * The lines in this factory that sit in a ring with `product`: each can be reached from every
 * other by following outputs into inputs. Empty when the line is not in a ring. A recipe that
 * eats its own output counts as a ring of one.
 */
export const getProductLoop = (factory: Factory, product: FactoryItem): FactoryItem[] => {
  const lines = factory.products.filter(p => p.id && p.recipe)
  if (!lines.includes(product)) {
    return []
  }

  const reach = (start: FactoryItem, forward: boolean): Set<FactoryItem> => {
    const seen = new Set<FactoryItem>()
    const stack = [start]
    while (stack.length) {
      const current = stack.pop() as FactoryItem
      for (const next of lines) {
        const linked = forward ? feeds(current, next) : feeds(next, current)
        if (linked && !seen.has(next)) {
          seen.add(next)
          stack.push(next)
        }
      }
    }
    return seen
  }

  // `product` is only in its own reach sets when some path leads back to it.
  const downstream = reach(product, true)
  if (!downstream.has(product)) {
    return []
  }
  const upstream = reach(product, false)
  return lines.filter(line => downstream.has(line) && upstream.has(line))
}

// What the part is asked for, leaving out the AWESOME Sink: it only takes what is left over, so
// it is not demand a line should be sized to.
const demandOf = (factory: Factory, part: string): number => {
  const partData = factory.parts[part]
  if (!partData) {
    return 0
  }
  return partData.amountRequired - (partData.amountRequiredSink ?? 0)
}

/**
 * How much of the part is asked for by anything other than the ring's own lines: exports, power,
 * custom buildings and lines outside the ring. When this is nothing, whatever the ring makes on
 * top of feeding itself is its output, not a surplus to trim away.
 */
export const loopExternalDemand = (factory: Factory, loop: FactoryItem[], part: string): number => {
  const internal = loop.reduce((sum, line) => sum + (line.requirements?.[part]?.amount ?? 0), 0)
  return demandOf(factory, part) - internal
}

// Solves A·x = b by Gaussian elimination with partial pivoting. Null when singular.
const solve = (matrix: number[][], rhs: number[]): number[] | null => {
  const n = rhs.length
  const a = matrix.map((row, i) => [...row, rhs[i]])
  for (let col = 0; col < n; col++) {
    let pivot = col
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) {
        pivot = row
      }
    }
    if (Math.abs(a[pivot][col]) < 1e-9) {
      return null
    }
    [a[col], a[pivot]] = [a[pivot], a[col]]
    for (let row = 0; row < n; row++) {
      if (row === col) {
        continue
      }
      const factor = a[row][col] / a[col][col]
      for (let k = col; k <= n; k++) {
        a[row][k] -= factor * a[col][k]
      }
    }
  }
  return a.map((row, i) => row[n] / row[i])
}

/**
 * The Qty for every line in `product`'s ring that leaves each part the ring makes exactly met,
 * or null when `product` is not in a ring or no sensible answer exists (one would have to go
 * negative, or the ring makes nothing net), in which case callers fall back to fixing the one
 * line.
 *
 * Each part the ring makes is balanced by one line: the line pressed for its own part, the first
 * in display order for the others. Any other ring line making the same part keeps its Qty, the
 * same way a plain Satisfy leaves a second line of the same item alone.
 */
export const solveProductLoop = (factory: Factory, product: FactoryItem): Map<FactoryItem, number> | null => {
  const loop = getProductLoop(factory, product)
  if (loop.length === 0) {
    return null
  }

  const variables: FactoryItem[] = []
  const parts: string[] = []
  for (const line of [product, ...loop.filter(l => l !== product)]) {
    if (!parts.includes(line.id)) {
      parts.push(line.id)
      variables.push(line)
    }
  }

  if (parts.some(part => !factory.parts[part])) {
    return null
  }

  // Imports and production only. Raw supply is the shortfall itself for a hand-gathered raw, so
  // it cannot be part of what is already covered; fixProductTarget makes the same choice.
  const remaining = parts.map(part => {
    const partData = factory.parts[part]
    return partData.amountSuppliedViaProduction + partData.amountSuppliedViaInput - demandOf(factory, part)
  })

  // Change in each line's Qty that brings every part's remaining to zero.
  const matrix = parts.map(part => variables.map(line => netPerUnit(line, part)))
  const delta = solve(matrix, remaining.map(r => -r))
  if (!delta) {
    return null
  }

  const result = new Map<FactoryItem, number>()
  for (const [i, line] of variables.entries()) {
    const amount = line.amount + delta[i]
    if (!Number.isFinite(amount) || amount < -1e-6) {
      return null
    }
    // Quantities are stored to three decimal places.
    result.set(line, Math.round(Math.max(0, amount) * 1000) / 1000)
  }
  return result
}

/**
 * The other lines a Satisfy or Trim on `product` would change, with the Qty each would get, so
 * the button can say it fixes a chain and name the rest of it. Lines whose Qty would not move are
 * left out. Empty for a line not in a ring.
 */
export const loopChainPartners = (factory: Factory, product: FactoryItem): { line: FactoryItem, amount: number }[] => {
  const solved = solveProductLoop(factory, product)
  if (!solved?.has(product)) {
    return []
  }
  return [...solved.entries()]
    .filter(([line, amount]) => line !== product && Math.abs(line.amount - amount) >= 0.001)
    .map(([line, amount]) => ({ line, amount }))
}
