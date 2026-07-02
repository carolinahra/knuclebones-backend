import { mock } from 'node:test'
import assert from 'node:assert/strict'

type AnyFn = (...args: any[]) => any

export interface MockFn<T extends AnyFn = AnyFn> {
  (...args: Parameters<T>): ReturnType<T>
  mockReturnValue(val: ReturnType<T>): this
  mockResolvedValue(val: Awaited<ReturnType<T>>): this
  mockRejectedValue(err: unknown): this
  mockResolvedValueOnce(val: Awaited<ReturnType<T>>): this
  mockRejectedValueOnce(err: unknown): this
  mockReturnValueOnce(val: ReturnType<T>): this
  mockImplementation(impl: T): this
  mockReset(): this
  mock: {
    calls: Array<{ arguments: Parameters<T> }>
    callCount(): number
    resetCalls(): void
  }
}

export function fn<T extends AnyFn = AnyFn>(defaultImpl?: T): MockFn<T> {
  let currentImpl: AnyFn | undefined = defaultImpl
  const onceQueue: AnyFn[] = []

  const m = mock.fn((...args: any[]) => {
    if (onceQueue.length > 0) return onceQueue.shift()!(...args)
    return currentImpl?.(...args)
  })

  return Object.assign(m, {
    mockReturnValue(val: any) { currentImpl = () => val; return this },
    mockResolvedValue(val: any) { currentImpl = () => Promise.resolve(val); return this },
    mockRejectedValue(err: any) { currentImpl = () => Promise.reject(err); return this },
    mockResolvedValueOnce(val: any) { onceQueue.push(() => Promise.resolve(val)); return this },
    mockRejectedValueOnce(err: any) { onceQueue.push(() => Promise.reject(err)); return this },
    mockReturnValueOnce(val: any) { onceQueue.push(() => val); return this },
    mockImplementation(impl: AnyFn) { currentImpl = impl; return this },
    mockReset() { currentImpl = undefined; onceQueue.length = 0; m.mock.resetCalls(); return this },
  }) as unknown as MockFn<T>
}

export function mocked<T>(f: T): T & MockFn {
  return f as T & MockFn
}

export function clearMocks(...fns: MockFn[]): void {
  fns.forEach(f => f.mockReset())
}

export function assertCalledWith(mockFn: MockFn, ...expected: any[]): void {
  const calls = mockFn.mock.calls
  const matched = calls.some(call => {
    try { assert.deepStrictEqual(call.arguments, expected); return true }
    catch { return false }
  })
  assert.ok(matched, `Expected mock to have been called with ${JSON.stringify(expected)}, got calls: ${JSON.stringify(calls.map(c => c.arguments))}`)
}

export function assertNotCalled(mockFn: MockFn): void {
  assert.strictEqual(mockFn.mock.callCount(), 0, `Expected mock not to have been called, but was called ${mockFn.mock.callCount()} time(s)`)
}
