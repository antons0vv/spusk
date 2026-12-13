import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { createWorkerEngine } from './infrastructure/worker/engine-client.js'
import { App } from './presentation/app.js'
import { routeForPath } from './presentation/routes.js'
import { createAppStore } from './presentation/store.js'
import './presentation/styles.css'

/** The only place where the interface meets the engine. */
const engine = createWorkerEngine(
  () =>
    new Worker(new URL('./infrastructure/worker/engine.worker.ts', import.meta.url), {
      type: 'module',
    }),
)

const root = document.getElementById('root')
if (root === null) throw new Error('index.html has no #root')

const route = routeForPath(window.location.pathname)
document.title = route.title

const tree = (
  <StrictMode>
    <App app={createAppStore(engine, { scheme: route.scheme })} route={route} />
  </StrictMode>
)

if (root.hasChildNodes()) {
  hydrateRoot(root, tree)
} else {
  createRoot(root).render(tree)
}
