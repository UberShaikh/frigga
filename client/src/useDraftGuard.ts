import { useEffect, useRef } from 'react'
import { useBlocker } from 'react-router'

export function useDraftGuard(dirty: boolean, prompt: string, saving = false) {
  const saved = useRef(false)
  useBlocker(() => !saved.current && (saving || (dirty && !window.confirm(prompt))))

  useEffect(() => {
    if (!dirty && !saving) return
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = true
    }
    function confirmSignOut(event: Event) {
      if (saving || !window.confirm(prompt)) event.preventDefault()
    }
    function protectDraft(event: Event) {
      if (!saved.current) event.preventDefault()
    }
    window.addEventListener('recheck:account-change', protectDraft)
    window.addEventListener('beforeunload', warn)
    window.addEventListener('recheck:before-signout', confirmSignOut)
    return () => {
      window.removeEventListener('recheck:account-change', protectDraft)
      window.removeEventListener('beforeunload', warn)
      window.removeEventListener('recheck:before-signout', confirmSignOut)
    }
  }, [dirty, prompt, saving])
  return saved
}
