import { useMemo } from 'react'

// React 17–19 callback refs receive null on removal. Respect pre-existing markers.
export function useLandscapeRef() {
  return useMemo(() => {
    let owned
    return node => {
      if (owned && owned !== node) { owned.removeAttribute('data-neui-landscape'); owned = undefined }
      if (node && !node.hasAttribute('data-neui-landscape')) {
        node.setAttribute('data-neui-landscape', '')
        owned = node
      }
    }
  }, [])
}
