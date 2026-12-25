import { Avatar, Badge, Chart, Collapse, Count, Icon, LockScreen, Notification, Phone, Row, Segmented, Stage, Window, type Act, type IconName } from '../../kit'
import './clean.css'

// Clean Schoonmaakbedrijf: a device pair telling one event. An employee clocks
// out, the phone gets the notification, and the dashboard takes the job in:
// a new row, the hours, the line and today's bar. Switching location is the
// loop's reset: each location is restored while it is out of sight.
// All names, customers and figures are illustrative.

type Job = { who: string; first: string; site: string; hours: number }
type Scene = { hours: number; delta: string; line: number[]; bars: number[]; jobs: Job[]; old: Job[] }

const SCENES: Scene[] = [
  {
    hours: 142.5,
    delta: '+8,2%',
    line: [84, 92, 88, 101, 98, 112, 109, 121, 118, 130, 134],
    bars: [52, 61, 58, 70, 66, 44],
    jobs: [
      { who: 'Samira B.', first: 'Samira', site: 'Kantoor De Linde', hours: 3.5 },
      { who: 'Youssef K.', first: 'Youssef', site: 'VvE Parkzicht', hours: 4 },
    ],
    old: [
      { who: 'Lisa V.', first: 'Lisa', site: 'Praktijk Oudwijk', hours: 2.5 },
      { who: 'Daan M.', first: 'Daan', site: 'School De Vliet', hours: 5 },
      { who: 'Noor A.', first: 'Noor', site: 'Showroom Overvecht', hours: 3 },
    ],
  },
  {
    hours: 86,
    delta: '+5,4%',
    line: [61, 58, 66, 64, 70, 69, 74, 72, 79, 77, 80],
    bars: [38, 42, 47, 40, 51, 30],
    jobs: [{ who: 'Eva D.', first: 'Eva', site: 'Praktijk Slotlaan', hours: 2.5 }],
    old: [
      { who: 'Tom H.', first: 'Tom', site: 'Kantoor Bosrand', hours: 4 },
      { who: 'Ines R.', first: 'Ines', site: 'VvE Lindehof', hours: 3 },
      { who: 'Karim S.', first: 'Karim', site: 'Hotel De Brink', hours: 6 },
    ],
  },
]

type S = { scene: number; done: [number, number]; notes: number[] }
const START: S = { scene: 0, done: [0, 0], notes: [] }
const POSTER: S = { scene: 0, done: [2, 0], notes: [0, 1] }
// Empty surface beside the segmented control: the cursor waits here, off every label
const REST = { wide: { x: 400, y: 118 }, compact: { x: 150, y: 88 } }
const NOTES = [SCENES[0].jobs[0], SCENES[0].jobs[1], SCENES[1].jobs[0]]
const dec = (n: number) => n.toLocaleString('nl-NL', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

/** One clock-out: the phone hears it first, the dashboard follows. */
async function clockOut(a: Act<S>, sc: 0 | 1, i: number, note: number) {
  await a.set((s) => ({ notes: [...s.notes, note] }))
  await a.wait(420)
  await a.set((s) => ({ done: sc === 0 ? [i + 1, s.done[1]] : [s.done[0], i + 1] }))
}

async function script(a: Act<S>) {
  a.mark('start')
  await a.wait(900)
  a.mark('eerste')
  await clockOut(a, 0, 0, 0)
  await a.wait(2300)
  a.mark('tweede')
  await clockOut(a, 0, 1, 1)
  await a.wait(2300)

  a.mark('zeist')
  await a.click('loc-1')
  await a.set({ scene: 1, notes: [] })
  await a.wait(150)
  await a.move(REST)
  await a.snap((s) => ({ done: [0, s.done[1]] }))
  await a.wait(300)
  a.mark('derde')
  await clockOut(a, 1, 0, 2)
  await a.wait(2300)

  a.mark('utrecht')
  await a.click('loc-0')
  await a.set({ scene: 0, notes: [] })
  await a.wait(150)
  await a.move(REST)
  await a.snap((s) => ({ done: [s.done[0], 0] }))
  await a.wait(150)
}

const NAV: { icon: IconName; label: string }[] = [
  { icon: 'home', label: 'Overzicht' },
  { icon: 'calendar', label: 'Planning' },
  { icon: 'clock', label: 'Uren' },
  { icon: 'user', label: 'Medewerkers' },
  { icon: 'file', label: 'Rapporten' },
]

function JobRow({ job }: { job: Job }) {
  return <Row pad={8} className="cln-row" lead={<Avatar name={job.who} size={28} />} title={job.site} subtitle={job.who} meta={<span className="cln-hours">{dec(job.hours)} uur</span>} />
}

function Location({ sc, s, compact }: { sc: 0 | 1; s: S; compact: boolean }) {
  const d = SCENES[sc]
  const n = s.done[sc]
  const added = d.jobs.slice(0, n).reduce((t, j) => t + j.hours, 0)
  return (
    <div className="cln-scene" data-on={s.scene === sc || undefined} aria-hidden={s.scene !== sc || undefined}>
      <div className="cln-kpi">
        <div>
          <div className="cln-label">Uren deze week <Badge tone="success">{d.delta}</Badge></div>
          <Count className="cln-total" value={d.hours + added} duration={900} format={dec} />
        </div>
        <Chart kind="bars" data={[...d.bars.slice(0, -1), d.bars[5] + n * 14]} max={76} width={compact ? 84 : 116} height={48} />
      </div>
      <Chart className="cln-line" data={[...d.line.slice(0, -1), d.line[10] + n * 9]} max={156} width={compact ? 292 : 400} height={compact ? 104 : 118} />
      <div className="cln-list">
        <div className="cln-listhead">Afgeronde opdrachten</div>
        {d.jobs.map((job, i) => ({ job, i })).reverse().map(({ job, i }) => (
          <Collapse key={job.who} open={n > i}><JobRow job={job} /></Collapse>
        ))}
        {d.old.map((job) => <JobRow key={job.who} job={job} />)}
      </div>
    </div>
  )
}

export default function CleanDashboard() {
  return (
    <Stage<S>
      width={960}
      height={540}
      compact={{ below: 640, width: 360, height: 640 }}
      initial={START}
      poster={POSTER}
      script={script}
      cursor={{ at: REST, idle: 900 }}
      accent="#1b6ca8"
      greys="cool"
      fidelity="realistic"
      className="cln"
    >
      {(s, _rect, layout) => (
        <>
          <Window url="cleanschoonmaakbedrijf.nl/dashboard" className="cln-window">
            <aside className="cln-side">
              <div className="cln-brand">Clean</div>
              {NAV.map((n, i) => (
                <div key={n.label} className="cln-nav" data-on={i === 0 || undefined}>
                  <Icon name={n.icon} size={14} />
                  <span>{n.label}</span>
                </div>
              ))}
            </aside>
            <div className="cln-main">
              <div className="cln-head">
                <div className="cln-title">Overzicht</div>
                <Segmented items={['Utrecht', 'Zeist']} value={s.scene} targets={['loc-0', 'loc-1']} cursor="hand" className="cln-seg" />
              </div>
              <div className="cln-scenes">
                <Location sc={0} s={s} compact={layout === 'compact'} />
                <Location sc={1} s={s} compact={layout === 'compact'} />
              </div>
            </div>
          </Window>

          <Phone width={layout === 'compact' ? 300 : 278} frame="pro" dark wallpaper="linear-gradient(168deg, #4f9bd0 0%, #1b6ca8 48%, #13517c 100%)" className="cln-phone">
            <LockScreen size="satellite" stack="top" date="Vrijdag 9 januari" time="9:41">
              {NOTES.map((job, i) => ({ job, i })).reverse().map(({ job, i }) => (
                <Collapse key={i} open={s.notes.includes(i)} reveal="drop" className="cln-note">
                  <Notification icon={<Icon name="check" filled size={22} />} title="Opdracht afgerond" body={`${job.first} · ${job.site}`} time="nu" />
                </Collapse>
              ))}
            </LockScreen>
          </Phone>
        </>
      )}
    </Stage>
  )
}
