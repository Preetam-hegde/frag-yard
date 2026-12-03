# Frag Yard: instructions for coding agents

A 2D side-view jetpack multiplayer shooter for the browser. Read `README.md`,
`docs/ARCHITECTURE.md` and `docs/GAME_RULES.md`, then your task file if you were given one.
`PRODUCT.md` and `DESIGN.md` hold the product and visual rules.

## Rules

- Node 24: `export PATH="$HOME/.nvm/versions/node/v24.22.0/bin:$PATH"`. The default `node` is too old.
- Test: `node --test "shared/test/*.test.ts" "server/test/*.test.ts" "client/test/*.test.ts"`.
  Run it before you start and before you finish.
- Play: `node server/src/main.ts`, then http://localhost:5173
- TypeScript with erasable syntax only; `.ts` extensions in imports; no `any` without a reason.
- No packages. If a package install fails, stop and report. Never disable certificate checks, change
  the proxy or registry, or vendor a copy by hand.
- Do not commit, push, deploy, create accounts or add secrets.
- Do not touch `art-source/` or `scripts/setup-env.sh`.
- Treat player names and chat as untrusted: never insert them as HTML.
- `shared/src/{constants,weapons,types,protocol,cosmetics,map,theme,index}.ts` and
  `client/src/fx/types.ts` are shared contracts. If you change one, say so in your final report.
- Generated files (`maps/*.json`, `assets/`, `client/src/fx/pixelfx/`) come from `tools/`. Change the
  tool and rebuild; do not edit them by hand.

## Done means

Tests pass, your acceptance list is checked item by item, and your report says what works and what
you did not verify.
