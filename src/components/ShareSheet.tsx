import { useEffect, useRef, useState } from 'react'
import { num, t, type Key } from '../lib/i18n.ts'
import type { Movie } from '../lib/movie.ts'
import { drawShare, FORMATS, subjectsOf, type Format, type Subject } from '../lib/share.ts'
import type { Stats, Units } from '../lib/stats.ts'
import { Icon } from './Icons.tsx'
import { Sheet } from './Sheet.tsx'

const SUBJECT: Record<Subject, Key> = { distance: 'p.distance', time: 'p.time', delays: 'p.delays', money: 'p.money', aircraft: 'p.aircraft' }
const PREVIEW = 0.5
const canSend = (type: string) => typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([], `a.${type.slice(6)}`, { type })] })

export function ShareSheet({ stats, name, year, units, currency, night: dark, subject: first = 'distance', video = false, onClose }: { stats: Stats; name: string; year: string; units: Units; currency: string; night: boolean; subject?: Subject; /** Opens on the video */ video?: boolean; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), opts = useRef<HTMLDivElement>(null), subjects = subjectsOf(stats)
  const [shape, setShape] = useState<Format | 'video'>(video ? 'video' : innerWidth <= 760 ? 'story' : 'post'), [night, setNight] = useState(dark), [subject, setSubject] = useState<Subject>(subjects.includes(first) ? first : 'distance'), [said, say] = useState('')
  const [part, setPart] = useState<number>(), [made, setMade] = useState<Blob>(), [film, setFilm] = useState<Movie>()
  const moving = shape === 'video', job = useRef(0), busy = part !== undefined

  useEffect(() => { if (shape === 'video') return; let off = false; say(''); void drawShare(canvas.current!, stats, { format: shape, night, subject, name, year, units, currency }, () => off); return () => { off = true } }, [shape, night, subject, stats, name, year, units, currency])
  useEffect(() => { opts.current?.querySelector('.seg [aria-checked=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' }) }, [subject])
  useEffect(() => {
    if (!moving) return
    let off = false
    say(''); setFilm(undefined); setMade(undefined)
    void import('../lib/movie.ts').then(({ movie }) => movie(stats, { name, year, units, night })).then((m) => { if (!off) setFilm(m) })
    return () => { off = true; job.current++; setPart(undefined) }
  }, [moving, night, stats, name, year, units])
  // It plays in the sheet, over and over, until it is being made into a file.
  useEffect(() => {
    if (!film || busy) return
    const c = canvas.current!, ctx = c.getContext('2d')!, began = performance.now(), calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    c.width = FORMATS.story[0] * PREVIEW; c.height = FORMATS.story[1] * PREVIEW
    let raf = 0
    const loop = (now: number) => { film.draw(ctx, calm ? film.long : (Math.max(0, now - began) / 1000) % (film.long + 0.6), PREVIEW); if (!calm) raf = requestAnimationFrame(loop) }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [film, busy])
  useEffect(() => () => { job.current++ }, [])

  const blob = () => new Promise<Blob>((ok, no) => canvas.current!.toBlob((b) => (b ? ok(b) : no(new Error('empty'))), 'image/png'))
  const file = `contrail-${year.toLowerCase()}`
  const keep = (b: Blob, type: string) => { const url = URL.createObjectURL(b); Object.assign(document.createElement('a'), { href: url, download: `${file}.${type}` }).click(); setTimeout(() => URL.revokeObjectURL(url), 5000) }
  const save = async () => keep(await blob(), 'png')
  const copy = () => navigator.clipboard.write([new ClipboardItem({ 'image/png': blob() })]).then(() => say(t('copied')), () => say(t('share.noCopy')))
  const send = async (b: Blob, type: string) => { try { await navigator.share({ files: [new File([b], `${file}.${type.slice(6)}`, { type })] }) } catch { /* dismissed */ } }
  const make = async () => {
    if (made) return keep(made, 'mp4')
    const id = ++job.current, ctx = canvas.current!.getContext('2d')!
    say(''); setPart(0)
    try {
      const { record } = await import('../lib/movie.ts')
      let shown = 0
      const b = await record(film!, (p, frame) => { if (job.current !== id) return false; const now = performance.now(); if (now - shown > 120) { shown = now; setPart(p); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(frame, 0, 0, canvas.current!.width, canvas.current!.height) } return true })
      if (!b || job.current !== id) return
      setMade(b); keep(b, 'mp4')
    } catch { if (job.current === id) say(t('share.noVideo')) }
    if (job.current === id) setPart(undefined)
  }
  const pick = <T,>(label: string, value: T, set: (v: T) => void, all: [T, Key][]) => <div className="seg" role="radiogroup" aria-label={label}>{all.map(([v, k]) => <button key={k} role="radio" aria-checked={value === v} onClick={() => set(v)}>{t(k)}</button>)}</div>
  const footer = moving ? (
    <div className="row">
      {busy
        ? <><button className="btn quiet big" onClick={() => { job.current++; setPart(undefined) }}>{t('stop')}</button><div className="btn big making" role="progressbar" aria-valuenow={Math.round(part * 100)} aria-label={t('share.saveVideo')}><i style={{ transform: `scaleX(${part})` }} /><span>{t('share.making', { n: num(Math.round(part * 100)) })}</span></div></>
        : <><button className={`btn big ${made && canSend('video/mp4') ? 'quiet' : 'primary'}`} disabled={!film} onClick={make}>{t('share.saveVideo')}</button>{made && canSend('video/mp4') && <button className="btn primary big" onClick={() => send(made, 'video/mp4')}><Icon name="share" size={18} />{t('bar.share')}</button>}</>}
    </div>
  ) : (
    <div className="row"><button className="btn quiet big" onClick={copy}><Icon name="copy" size={18} />{said || t('copy')}</button>{canSend('image/png') ? <><button className="btn quiet big" onClick={save} aria-label={t('share.save')}><Icon name="drop" size={18} />{t('save')}</button><button className="btn primary big" onClick={async () => send(await blob(), 'image/png')}><Icon name="share" size={18} />{t('bar.share')}</button></> : <button className="btn primary big" onClick={save}>{t('share.save')}</button>}</div>
  )
  const [w, h] = FORMATS[moving ? 'story' : shape]
  return (
    <Sheet title={t('bar.share')} onClose={onClose} busy={busy} footer={footer}>
      <div className="share-stage"><canvas ref={canvas} key={moving ? 'video' : 'image'} width={w} height={h} role="img" aria-label={t(moving ? 'share.video' : 'share.image')} /></div>
      <div className="share-opts" ref={opts}>
        <div className="row">{pick(t('share.shape'), shape, setShape, [['video', 'share.video'], ['story', 'share.story'], ['post', 'share.post']])}{(moving || subject !== 'delays') && pick(t('share.look'), night, setNight, [[false, 'look.day'], [true, 'look.night']])}</div>
        {moving ? <p className="fine" role="status">{said || t('share.videoNote')}</p> : subjects.length > 1 && pick(t('share.what'), subject, setSubject, subjects.map((s) => [s, SUBJECT[s]]))}
      </div>
    </Sheet>
  )
}
