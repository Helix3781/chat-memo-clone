/**
 * node --experimental-strip-types 场景下的模块解析钩子：
 * - `@shared/*` → `src/shared/*.ts`（tsconfig paths 无运行时语义）
 * - 无扩展名相对导入 → 尝试 `.ts` / `/index.ts`
 *
 * 由 scripts/verify-capture.mjs 通过 module.register() 挂载。
 */
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const sharedBase = new URL('../src/shared/', import.meta.url)

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('@shared/')) {
    const target = new URL(`${specifier.slice('@shared/'.length)}.ts`, sharedBase)
    return nextResolve(target.href, context)
  }
  if (
    (specifier.startsWith('./') || specifier.startsWith('../')) &&
    !/\.(ts|tsx|js|mjs|cjs|json|node)$/i.test(specifier)
  ) {
    for (const suffix of ['.ts', '/index.ts']) {
      const target = new URL(`${specifier}${suffix}`, context.parentURL)
      if (existsSync(fileURLToPath(target))) return nextResolve(target.href, context)
    }
  }
  return nextResolve(specifier, context)
}
