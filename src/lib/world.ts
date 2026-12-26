import type { GeoPermissibleObjects } from 'd3-geo'
import { feature, mesh } from 'topojson-client'
import small from 'world-atlas/countries-110m.json'

export interface World { land: GeoPermissibleObjects; borders: GeoPermissibleObjects; countries: { properties: { name: string } }[] }
const world = (t: any): World => ({ land: feature(t, t.objects.land) as any, borders: mesh(t, t.objects.countries, (a, b) => a !== b), countries: (feature(t, t.objects.countries) as any).features })

export const coarseWorld = world(small)
let fine: Promise<World> | undefined
export const fineWorld = () => (fine ??= import('world-atlas/countries-50m.json').then((m) => world(m.default)))
