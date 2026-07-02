import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * True when a keyboard event targets a form control or ARIA widget — canvas
 * shortcuts (Delete, arrows, tool hotkeys) must not fire while the user
 * interacts with switches/sliders/selects in the panels (QA-D3).
 */
export function isEditableEventTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el || typeof el.tagName !== "string") return false
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return true
  if (el.isContentEditable) return true
  const role = el.getAttribute?.("role")
  return (
    !!role &&
    /^(textbox|searchbox|switch|slider|checkbox|radio|combobox|spinbutton|listbox|option|menuitem|menuitemcheckbox|menuitemradio)$/.test(
      role,
    )
  )
}
