import { describe, it, beforeAll, afterAll } from 'vitest'
import { KnuckleBonesHarness } from './utils/harness'

describe('Harness smoke test', () => {
  const harness = new KnuckleBonesHarness()
  beforeAll(() => harness.setup())
  afterAll(() => harness.teardown())

  it('harness setup/teardown completes without error', () => {
    // if beforeAll succeeded, harness is working
  })
})
