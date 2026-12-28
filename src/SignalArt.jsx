import React from 'react'

// Lightweight vector illustrations, independent of connection state or live measurements.
export default function SignalArt({ kafka = false }) {
  const id = kafka ? 'stream' : 'series'
  const a = kafka ? '#ff975d' : '#46cfae',
    b = kafka ? '#ffdfab' : '#c5ffe5'
  return (
    <div className={'signalArt ' + id} aria-hidden="true">
      <svg viewBox="0 0 340 162" fill="none">
        <defs>
          <linearGradient id={id} x1="0%" x2="100%">
            <stop stopColor={b} />
            <stop offset=".33" stopColor={a} />
            <stop offset="1" stopColor={kafka ? '#ad4522' : '#167867'} />
          </linearGradient>
          <pattern width="32" height="16" id={id + 'grid'} patternUnits="userSpaceOnUse">
            <path d="M0 0L32 16M32 0L0 16" stroke="#b2e1dc" strokeOpacity=".12" strokeWidth=".6" />
          </pattern>
        </defs>
        <rect width="340" height="162" fill={'url(#' + id + 'grid)'} />
        <g stroke={a} strokeWidth="1.4" strokeLinejoin="round">
          <path
            d="M-10 142L88 93L137 117L219 76L285 109L358 72M-10 96L62 132L137 95M362 32L276 75L193 33"
            opacity=".55"
          />
          <path
            className="travel"
            d="M-10 142L88 93L137 117L219 76L285 109L358 72"
            stroke={b}
            strokeDasharray="9 60"
          />
        </g>
        {[
          [62, 132],
          [88, 93],
          [137, 117],
          [285, 109],
          [276, 75],
        ].map(([x, y]) => (
          <g key={x}>
            <circle cx={x} cy={y} r="7" fill={a} opacity=".2" />
            <circle cx={x} cy={y} r="3" fill={b} />
          </g>
        ))}
        {kafka ? (
          <g transform="translate(115 89)">
            {[0, 1, 2].map((i) => (
              <g key={i} transform={'translate(' + i * 30 + ' ' + i * 15 + ')'}>
                {[0, 1, 2, 3].map((j) => (
                  <g key={j} transform={'translate(' + j * 26 + ' ' + j * -13 + ')'}>
                    <path
                      d="M0 0V-20L23 -31.5L46 -20V0L23 11.5Z"
                      fill={i === 1 ? '#90bdb5' : 'url(#stream)'}
                      stroke="#342d28"
                      strokeWidth="1.4"
                    />
                    <path d="M0 -20L23 -31.5L46 -20L23 -8.5Z" fill={i === 1 ? '#d0e7dd' : b} />
                    <path d="M23 -8.5V11.5L46 0V-20Z" fill="#19242b" opacity=".35" />
                  </g>
                ))}
              </g>
            ))}
          </g>
        ) : (
          <g transform="translate(211 108)">
            <ellipse rx="69" ry="27" cy="8" fill="#0e2023" stroke="#63ad9e" strokeDasharray="3 6" />
            {[0, 1, 2].map((i) => (
              <g key={i} transform={'translate(0 ' + -25 * i + ')'}>
                <path d="M-50 -19 V0 A50 18 0 0 0 50 0 V-19Z" fill="url(#series)" />
                <ellipse rx="50" ry="18" cy="-19" fill={i === 2 ? b : '#183f3d'} stroke={a} />
                <circle cx="-30" cy="4" r="2.5" fill="#143f37" />
                <circle cx="-22" cy="6" r="2.5" fill="#fff" />
              </g>
            ))}
            <path
              stroke="#157361"
              strokeWidth="2.5"
              strokeLinejoin="round"
              d="M-32 -69h17l6 -6 11 14 8 -11 6 3h16"
            />
          </g>
        )}
      </svg>
      <strong>{kafka ? 'Kafka' : 'TDengine'}</strong>
      <small>{kafka ? 'EVENT STREAM' : 'TIME SERIES'}</small>
    </div>
  )
}
