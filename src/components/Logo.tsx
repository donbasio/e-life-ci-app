import { cn } from '@/lib/utils'

/**
 * Logo E-LIFE Côte d'Ivoire, identique à www.e-life.ci :
 * pictogramme officiel (tracés du PDF HD) + mot « e-LIFE » en police Denam
 * (« e » orange, « -LIFE » en dégradé bleu canard) + « Côte d'Ivoire ».
 * variant « dark » : sur fond sombre (bleu pétrole éclairci, comme le site) ;
 * variant « light » : sur fond clair (bleu pétrole officiel).
 */
export function LogoMark({ variant = 'light', className }: { variant?: 'light' | 'dark'; className?: string }) {
  const id = `elife-teal-${variant}`
  const [a, b] = variant === 'dark' ? ['#1E8BA8', '#0C6178'] : ['#00576f', '#00323b']
  return (
    <svg viewBox="86 33 253 274" className={className} aria-hidden>
      <defs>
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="89.146" y1="0" x2="336.224" y2="0">
          <stop offset="0" stopColor={a} /><stop offset="1" stopColor={b} />
        </linearGradient>
      </defs>
      <path fill={`url(#${id})`} transform="matrix(1 0 0 -1 0 394.658)" d="M 206.266 358.394 C 194.943 358.394 145.658 317.767 115.687 293.79 C 85.715 269.814 91.27 265.179 89.711 256.493 C 88.444 249.433 89.711 218.453 89.711 218.453 C 222.917 203.059 212.26 92.65 212.26 92.65 C 320.156 89.986 308.833 94.648 323.487 103.973 C 338.139 113.297 336.14 146.598 336.14 146.598 C 333.476 129.282 326.15 124.619 308.833 115.962 C 291.516 107.303 230.908 113.297 230.908 113.297 C 213.592 226.521 110.358 236.512 110.358 236.512 C 109.693 255.827 112.357 261.156 117.019 267.15 C 121.681 273.144 179.625 317.102 203.602 335.749 C 227.578 354.399 249.557 339.079 249.557 339.079 C 229.367 357.027 220.512 358.444 211.456 358.444 C 209.758 358.444 208.054 358.394 206.266 358.394 Z" />
      <g fill={variant === 'dark' ? '#E86C35' : '#df6a33'}>
        <path transform="matrix(1 0 0 -1 201.5943 59.5738)" d="M 0 0 C 0 0 23.311 16.651 46.621 5.328 C 46.621 5.328 115.888 -45.29 122.549 -54.614 C 129.209 -63.939 135.204 -59.276 134.537 -115.223 C 133.871 -171.169 137.201 -193.012 128.543 -203.07 C 119.885 -213.128 110.56 -222.452 99.238 -221.786 C 99.238 -221.786 113.224 -219.123 114.556 -199.807 C 115.888 -180.493 118.552 -83.281 115.223 -73.942 C 111.892 -64.605 78.688 -43.958 67.317 -34.633 C 55.946 -25.309 23.098 2.47 15.319 3.33 C 7.539 4.19 3.33 1.332 0 0 Z" />
        <path transform="matrix(1 0 0 -1 88.5252 198.6281)" d="M 0 0 C 0 0 97.462 1.11 102.124 -104.121 L 81.477 -104.121 C 81.477 -104.121 79.701 -22.867 0 -20.202 Z" />
        <path transform="matrix(1 0 0 -1 88.5252 259.4583)" d="M 0 0 C 0 0 36.854 0 40.183 -43.291 L 62.162 -43.291 C 62.162 -43.291 57.723 17.317 0 19.315 Z" />
        <path transform="matrix(1 0 0 -1 88.5252 302.7492)" d="M 0 0 L 0 19.314 C 0 19.314 12.876 23.977 20.203 0 Z" />
      </g>
    </svg>
  )
}

export function Logo({ variant = 'light', size = 'md', className }: { variant?: 'light' | 'dark'; size?: 'md' | 'lg'; className?: string }) {
  const big = size === 'lg'
  return (
    <span className={cn('elife-logo inline-flex select-none items-center', big ? 'gap-3.5' : 'gap-2.5', className)} aria-label="E-LIFE Côte d’Ivoire">
      <LogoMark variant={variant} className={big ? 'size-14' : 'size-10'} />
      <span className="flex flex-col items-center">
        <span className={cn('elife-logo-word', big ? 'text-[34px]' : 'text-2xl')}><em>e</em>-LIFE</span>
        <small className={cn('elife-logo-sub', big ? 'text-[13px]' : 'text-[10px]')}>Côte d’Ivoire</small>
      </span>
    </span>
  )
}
