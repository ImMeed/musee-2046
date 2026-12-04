import type { Slot } from '../hall3d/models/manifest'
import type { PicturePlacement } from './layout'
import { PICTURES } from './layout'
import type { StopId } from './path'

interface Base {
  /** Exhibit id in exhibits.json: title, year and texts come from there. */
  id: string
  /** Manifest slot holding the file and its credit (web/public/models/manifest.json). */
  slot: Slot
  stop: Exclude<StopId, 'entrance'>
}

export interface PictureExhibit extends Base {
  kind: 'picture'
  placement: PicturePlacement
  /** Width / height of the image, so the frame never jumps when the file arrives. */
  aspect: number
}

export interface ObjectExhibit extends Base {
  kind: 'object'
  /** Turn on the plinth (radians), to show the model's best side to the arc. */
  turn: number
}

export type TourExhibit = PictureExhibit | ObjectExhibit

export const TOUR_EXHIBITS: TourExhibit[] = [
  {
    kind: 'picture',
    id: 'premiere-image-trou-noir',
    slot: 'image:premiere-image-trou-noir',
    stop: 'first',
    placement: PICTURES.first,
    aspect: 2048 / 1193,
  },
  { kind: 'object', id: 'james-webb-lance', slot: 'highlight:james-webb-lance', stop: 'object', turn: 0 },
  {
    kind: 'picture',
    id: 'curiosity-rover-mars',
    slot: 'image:curiosity-rover-mars',
    stop: 'second',
    placement: PICTURES.second,
    aspect: 1920 / 1169,
  },
]

export const exhibitAt = (stop: StopId) => TOUR_EXHIBITS.find((e) => e.stop === stop)

export const fileUrl = (file: string) => (file.startsWith('/') ? file : `/models/${file}`)
