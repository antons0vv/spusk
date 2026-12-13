import { type RouteInfo, SCHEME_ROUTES } from './routes.js'

type Link = { readonly text: string; readonly href: string }
/** A line: a label, one or more links and a gray note. */
type Line = { readonly label: string; readonly links: readonly Link[]; readonly note?: string }

const one = (label: string, text: string, href: string): Line => ({
  label,
  links: [{ text, href }],
})

/** Author and contacts. The source link is required: the AGPL demands it of a hosted copy. */
const AUTHOR: readonly Line[] = [
  one('author', 'Anton Volnenko', 'https://github.com/antons0vv'),
  one('email', 'antons0vv@gmail.com', 'mailto:antons0vv@gmail.com'),
  {
    label: 'social',
    links: [
      { text: 'telegram', href: 'https://t.me/antons_vv' },
      { text: 'instagram', href: 'https://instagram.com/antons_vv' },
    ],
    note: '@antons_vv',
  },
  one('source', 'github.com/antons0vv/spusk', 'https://github.com/antons0vv/spusk'),
]

/** Third-party code and typeface whose licenses ask for a mention. */
const CREDITS: readonly Line[] = [
  one('license', 'AGPL-3.0-or-later', 'https://www.gnu.org/licenses/agpl-3.0.html'),
  one('engine', 'MuPDF by Artifex Software', 'https://mupdf.com'),
  one('typeface', 'Alice by Cyreal', 'https://github.com/cyrealtype/Alice'),
]

const Lines = ({ lines }: { lines: readonly Line[] }) => (
  <div className="grid grid-cols-[4.6em_minmax(0,1fr)] gap-x-[1em]">
    {lines.map((line) => (
      <div key={line.label} className="contents">
        <span className="text-mute">{line.label}</span>
        <span className="inline-flex flex-wrap gap-x-[0.6em]">
          {line.links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              target={link.href.startsWith('mailto:') ? undefined : '_blank'}
              rel="noreferrer"
              className="hover:underline"
            >
              {link.text}
            </a>
          ))}
          {line.note !== undefined && <span className="text-mute">{line.note}</span>}
        </span>
      </div>
    ))}
  </div>
)

/** Plain links between the four scheme pages, shown on the empty screen and 404 page. */
export const SchemeLinks = ({ activePath }: { activePath?: RouteInfo['path'] }) => (
  <nav aria-label="imposition schemes" className="grid grid-cols-[4.6em_minmax(0,1fr)] gap-x-[1em]">
    <span className="text-mute">schemes</span>
    <span className="inline-flex flex-wrap gap-x-[0.8em]">
      {SCHEME_ROUTES.map((item) => {
        const active = item.path === activePath
        return (
          <a
            key={item.path}
            href={item.path}
            aria-current={active ? 'page' : undefined}
            className={active ? 'text-ink' : 'text-mute hover:text-ink hover:underline'}
          >
            {item.navLabel}
          </a>
        )
      })}
    </span>
  </nav>
)

/**
 * Empty-screen sidebar: route-specific heading, explanation and scheme links above author &
 * license credits. Rendered identically during pre-rendering and in the browser.
 */
export const EmptySidebar = ({ route }: { route: RouteInfo }) => (
  <div className="flex flex-col gap-y-[1lh]">
    <div className="flex flex-col gap-y-[0.5lh]">
      <div>
        {route.path === '/' ? (
          <p className="text-mute">spusk</p>
        ) : (
          <p>
            <a href="/" className="text-mute hover:text-ink hover:underline">
              spusk
            </a>
          </p>
        )}
        <h1>{route.h1}</h1>
      </div>
      {route.body.map((paragraph) => (
        <p key={paragraph} className="text-mute">
          {paragraph}
        </p>
      ))}
    </div>
    <SchemeLinks activePath={route.path} />
    <div className="mt-[1lh] flex flex-col gap-y-[1lh]">
      <Lines lines={AUTHOR} />
      <Lines lines={CREDITS} />
    </div>
  </div>
)

/** Compact "about" panel shown when opened from the work screen via "about". */
export const About = () => (
  <div className="flex flex-col gap-y-[1lh]">
    <div>
      <p>spusk</p>
      <p>
        imposition for print, right in the browser. files are processed on your computer and never
        uploaded anywhere.
      </p>
    </div>
    <Lines lines={AUTHOR} />
    <Lines lines={CREDITS} />
  </div>
)
