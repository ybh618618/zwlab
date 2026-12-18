import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { shelfSample } from '../model/stock'
import { cachedThumbnail, requestThumbnail } from '../model/three/thumbnails'
import { Artwork } from './Artwork'

export const ModelThumbnail = memo(function ModelThumbnail({
  kind = '',
  reagent,
  gasJar = false,
}: {
  kind?: string
  reagent?: string
  gasJar?: boolean
}) {
  const name = reagent ? `stock:${reagent}:${gasJar}` : `device:${kind}`
  const vessel = useMemo(() => shelfSample(kind, reagent, gasJar), [kind, reagent, gasJar])
  const ref = useRef<HTMLSpanElement>(null)
  const [image, setImage] = useState<{ name: string; url: string }>()
  const url = (image?.name === name ? image.url : undefined) ?? cachedThumbnail(name)
  useEffect(() => {
    if (url) return
    let unsubscribe: ReturnType<typeof requestThumbnail>
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        observer.disconnect()
        unsubscribe = requestThumbnail(name, vessel, (url) => setImage({ name, url }))
      },
      { rootMargin: '60px' },
    )
    observer.observe(ref.current!)
    return () => {
      observer.disconnect()
      unsubscribe?.()
    }
  }, [name, vessel, url])
  return (
    <span ref={ref} className="modelThumbnail" aria-hidden="true">
      {url ? (
        <img src={url} alt="" draggable={false} data-thumbnail="three" />
      ) : (
        <Artwork kind={vessel.key} v={vessel} />
      )}
    </span>
  )
})
