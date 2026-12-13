import { useCallback, useEffect, useRef, useState } from 'react'
import { useStore } from 'zustand'
import type { Settings } from '../application/settings.js'
import { About, EmptySidebar, SchemeLinks } from './about.js'
import { CropMarks } from './crop-marks.js'
import { DropScreen } from './drop-screen.js'
import { type RouteInfo, routeForScheme } from './routes.js'
import { Shell } from './shell.js'
import type { AppStore } from './store.js'
import { WorkScreen } from './work-screen.js'

const isFileDrag = (e: DragEvent) => e.dataTransfer?.types.includes('Files') ?? false

/** The whole window takes a file on any screen: a second PDF replaces the first. */
const useFileDrop = (onFile: (file: File) => void) => {
  const [dragging, setDragging] = useState(false)
  useEffect(() => {
    // dragenter and dragleave arrive in pairs for every nested element.
    let depth = 0
    const enter = (e: DragEvent) => {
      if (!isFileDrag(e)) return
      depth += 1
      setDragging(true)
    }
    const leave = (e: DragEvent) => {
      if (!isFileDrag(e)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setDragging(false)
    }
    const over = (e: DragEvent) => {
      if (isFileDrag(e)) e.preventDefault()
    }
    const drop = (e: DragEvent) => {
      if (!isFileDrag(e)) return
      e.preventDefault()
      depth = 0
      setDragging(false)
      const file = e.dataTransfer?.files[0]
      if (file !== undefined) onFile(file)
    }
    window.addEventListener('dragenter', enter)
    window.addEventListener('dragleave', leave)
    window.addEventListener('dragover', over)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragenter', enter)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('dragover', over)
      window.removeEventListener('drop', drop)
    }
  }, [onFile])
  return dragging
}

const aboutInUrl = () => typeof window !== 'undefined' && window.location.hash === '#about'

/**
 * The "about" page opens at #about so that it can be linked to.
 * The browser's back button closes it: pushState doesn't fire hashchange, hence popstate.
 */
const useAbout = (): [boolean, (open: boolean) => void] => {
  const [open, setOpen] = useState(aboutInUrl)
  useEffect(() => {
    const sync = () => setOpen(aboutInUrl())
    window.addEventListener('hashchange', sync)
    window.addEventListener('popstate', sync)
    return () => {
      window.removeEventListener('hashchange', sync)
      window.removeEventListener('popstate', sync)
    }
  }, [])
  const set = useCallback((next: boolean) => {
    // No hash in the address: otherwise a closed page would leave "#" in the browser's address bar.
    const url = next ? '#about' : window.location.pathname + window.location.search
    window.history.pushState(null, '', url)
    setOpen(next)
  }, [])
  return [open, set]
}

const noop = () => {}

/**
 * Static pre-rendered empty state: identical to `<App>` on its first render so `hydrateRoot`
 * matches without mismatches or vanishing copy.
 */
export const EmptyApp = ({ route }: { route: RouteInfo }) => (
  <>
    <CropMarks />
    <input type="file" accept="application/pdf,.pdf" className="hidden" />
    <Shell sidebar={<EmptySidebar route={route} />}>
      <DropScreen
        screen={{ kind: 'empty', notice: 'none' }}
        dragging={false}
        onPick={noop}
        onSample={noop}
        onUnlock={noop}
      />
    </Shell>
  </>
)

/** Pre-rendered 404 page sharing the same sheet frame and navigation. */
export const NotFoundPage = () => (
  <>
    <CropMarks />
    <Shell
      sidebar={
        <div className="flex flex-col gap-y-[1lh]">
          <About />
          <SchemeLinks />
        </div>
      }
    >
      <div className="flex flex-col items-center justify-center text-center">
        <h1>nothing at this address</h1>
        <a href="/" className="mt-[0.8lh] text-mute hover:text-ink hover:underline">
          open spusk
        </a>
      </div>
    </Shell>
  </>
)

export const App = ({ app, route: initialRoute }: { app: AppStore; route: RouteInfo }) => {
  const state = useStore(app.store)
  const { actions } = app
  const picker = useRef<HTMLInputElement>(null)
  const [route, setRoute] = useState(initialRoute)
  const [about, setAbout] = useAbout()
  const openFile = useCallback(
    (file: File) => {
      setAbout(false)
      void actions.open(file)
    },
    [actions, setAbout],
  )
  const openSample = useCallback(() => {
    void (async () => {
      try {
        const res = await fetch(route.sample.path)
        if (!res.ok) {
          actions.fail('unreadable')
          return
        }
        const bytes = await res.arrayBuffer()
        openFile(new File([bytes], route.sample.name, { type: 'application/pdf' }))
      } catch {
        actions.fail('unreadable')
      }
    })()
  }, [actions, openFile, route.sample.name, route.sample.path])
  const update = useCallback(
    (patch: Partial<Settings>) => {
      actions.update(patch)
      if (patch.scheme !== undefined) {
        const next = routeForScheme(patch.scheme)
        setRoute(next)
        if (window.location.pathname !== next.path) {
          window.history.replaceState(
            null,
            '',
            next.path + window.location.search + window.location.hash,
          )
          document.title = next.title
        }
      }
    },
    [actions],
  )
  const dragging = useFileDrop(openFile)
  const pick = () => picker.current?.click()

  return (
    <>
      <CropMarks />
      <input
        ref={picker}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const file = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (file !== undefined) openFile(file)
        }}
      />
      {state.screen.kind === 'ready' ? (
        <WorkScreen
          state={state}
          doc={state.screen.doc}
          update={update}
          show={actions.show}
          onExport={() => void actions.exportPdf()}
          onCancel={actions.cancelExport}
          about={about}
          onAbout={setAbout}
          dragging={dragging}
        />
      ) : (
        <Shell sidebar={<EmptySidebar route={route} />}>
          <DropScreen
            screen={state.screen}
            dragging={dragging}
            onPick={pick}
            onSample={openSample}
            onUnlock={(password) => void actions.unlock(password)}
          />
        </Shell>
      )}
    </>
  )
}
