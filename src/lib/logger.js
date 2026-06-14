export const log = {
  stage: (n, title) => console.error(`\n── Stage ${n}: ${title}`),
  info:  (s) => console.error(`   ${s}`),
  ok:    (s) => console.error(`   ✓ ${s}`),
  warn:  (s) => console.error(`   ! ${s}`),
  fail:  (s) => console.error(`   ✗ ${s}`),
  done:  (s) => console.error(`\n${s}`),
};
