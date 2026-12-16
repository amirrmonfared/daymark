import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

export function Caption({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <span className="caption">
      <Icon size={15} strokeWidth={1.8} aria-hidden="true" />
      {children}
    </span>
  )
}

type SwitchRowProps = { icon: LucideIcon; label: string; hint?: string; children: ReactNode }
export function SwitchRow({ icon: Icon, label, hint, children }: SwitchRowProps) {
  return (
    <div className="optionrow row">
      <Icon size={17} strokeWidth={1.75} aria-hidden="true" />
      <span className="column space">
        {label}
        {hint && <small>{hint}</small>}
      </span>
      {children}
    </div>
  )
}
