// 2026-12-07: a fake eth_simulateV1 wrapped around a test's own fake node (mcp-sim.js tests). It records each sequence it is asked and
// answers status 0x1 for every call, except the step `revertAt` (0-based) which reverts. Every other method goes to the wrapped node.
export const avecSim = (base, { revertAt = -1, log = [] } = {}) => {
  const f = async (m, p) => {
    if (m !== 'eth_simulateV1') return base(m, p);
    const calls = p[0].blockStateCalls[0].calls; log.push(calls);
    return [{ calls: calls.map((c, i) => (i === revertAt ? { status: '0x0', error: { message: 'execution reverted' } } : { status: '0x1' })) }];
  };
  f.log = log;
  return f;
};
