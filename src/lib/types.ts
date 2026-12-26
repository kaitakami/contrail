export interface Money { amount: number; currency: string }

export interface Flight {
  id: string
  /** Local departure date, YYYY-MM-DD */
  date: string
  /** Local wall-clock times, HH:MM */
  depTime?: string
  arrTime?: string
  /** IATA airline code when known */
  airline?: string
  /** Digits only */
  number?: string
  from: string
  to: string
  aircraft?: string
  tail?: string
  seat?: string
  cabin?: string
  /** Arrival delay in minutes, negative when early */
  delay?: number
  /** Where the delay came from: official records, an airline email, another app, or typed in */
  delaySource?: 'record' | 'email' | 'app' | 'you'
  /** Door-to-door minutes, only when a source states it */
  minutes?: number
  /** This flight's share of what the booking cost, as charged */
  price?: Money
  refund?: Money
  /** Set when the flight never happened. It stays in the logbook but counts for nothing. */
  status?: 'canceled' | 'changed'
  /** The person said they flew it, so later emails can't mark it canceled */
  confirmed?: boolean
  /** Fingerprint of the booking reference, so a later email can find the flights it is about */
  booking?: string
}

export type Flag = 'unsure' | 'canceled' | 'rebooked' | 'removed'

/** A flight found during import, before the person approves it. */
export interface Found extends Omit<Flight, 'id'> {
  /** Booking reference as printed. Only its fingerprint is saved. */
  pnr?: string
  /** An email about a booking that names no route: "your trip ABC123 is canceled". from and to are empty. */
  notice?: boolean
  flag?: Flag
  /** What it was read from: an email subject or file name */
  origin: string
  /** When the source was written, epoch ms */
  seen?: number
}
