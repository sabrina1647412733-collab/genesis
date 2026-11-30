import { useId } from 'react';

// Original, class-level drawings. These are visual identifiers, not reconstructions of a specimen.
const outlines: Record<string, string> = {
  兽脚类:
    'M76 252 Q122 247 181 213 Q214 189 246 188 Q273 182 294 161 L310 132 L344 124 L367 137 L367 153 L335 159 L321 176 L300 178 Q306 202 294 218 L283 234 L304 255 L297 282 L316 288 L287 290 L279 280 L282 258 L260 243 L246 228 L233 246 L222 278 L239 287 L209 287 L207 277 L214 239 Q196 228 181 230 Q124 253 76 252 Z',
  蜥脚形类:
    'M49 249 Q105 240 155 222 Q182 181 244 201 Q270 204 286 180 Q302 145 313 91 Q317 70 335 72 L352 81 L349 94 L333 96 Q335 161 320 202 Q310 228 287 237 L286 284 L300 290 L273 290 L267 247 L251 244 L243 284 L255 291 L230 291 L226 246 L204 242 L193 283 L205 290 L178 290 L176 247 Q113 255 49 249 Z',
  鸟脚类:
    'M49 246 Q110 241 164 219 Q185 186 231 188 Q258 185 288 151 L312 140 L343 146 L361 160 L352 171 L325 169 L300 183 L279 206 L281 230 L304 267 L320 279 L299 281 L279 257 L260 236 L245 229 L229 252 L223 279 L238 288 L210 288 L211 273 L213 241 L192 236 Q115 253 49 246 Z',
  角龙类:
    'M63 242 Q97 222 140 211 Q188 184 248 210 L270 174 L294 186 L315 162 L322 202 L345 215 L359 241 L347 257 L322 247 L306 252 L293 245 L286 282 L301 289 L274 289 L264 250 L238 247 L226 281 L239 289 L211 289 L209 251 L180 247 L163 279 L176 289 L147 289 L146 248 L122 244 Z',
  剑龙类:
    'M54 250 L118 231 L129 208 L141 214 L153 183 L170 200 L185 174 L200 195 L219 176 L233 201 L254 194 L267 218 L286 225 L307 220 L330 233 L343 249 L330 259 L302 252 L278 248 L273 279 L286 289 L260 289 L251 252 L223 251 L208 280 L221 289 L195 289 L193 252 L166 247 L151 278 L165 287 L139 287 L138 247 L99 254 Z',
  甲龙类:
    'M47 248 L67 235 L87 241 L134 222 L155 203 L178 211 L197 194 L218 207 L238 199 L255 218 L275 214 L291 232 L324 229 L349 242 L353 256 L331 266 L306 256 L282 254 L281 279 L295 288 L267 288 L255 260 L223 258 L211 281 L224 288 L198 288 L190 258 L160 253 L146 278 L159 286 L133 286 L127 250 L89 253 L72 263 L50 261 Z',
  肿头龙类:
    'M52 246 Q113 242 166 218 Q193 192 231 192 Q260 186 282 155 L297 136 Q308 116 330 123 L345 137 L359 153 L349 162 L330 159 L311 178 L292 202 L289 222 L312 264 L327 279 L301 281 L284 254 L263 234 L246 229 L228 256 L224 279 L240 288 L211 288 L213 269 L215 240 L190 236 Q114 252 52 246 Z',
};
export default function CladeDrawing({ clade = '兽脚类' }: { clade?: string | null }) {
  const id = useId().replaceAll(':', '');
  const outline = outlines[clade || ''] || outlines['兽脚类'];
  return (
    <figure className="clade-drawing">
      <svg
        viewBox="0 0 420 340"
        role="img"
        aria-label={`${clade || '恐龙'}类群轮廓示意，非物种或标本复原`}
      >
        <defs>
          <radialGradient id={id}>
            <stop stopColor="#718f99" stopOpacity=".17" />
            <stop offset="1" stopColor="#718f99" stopOpacity="0" />
          </radialGradient>
          <clipPath id={id + '-clip'}>
            <path d={outline} />
          </clipPath>
        </defs>
        <ellipse cx="218" cy="207" rx="198" ry="135" fill={`url(#${id})`} />
        <g stroke="#91b4bd" fill="none" strokeWidth=".6" opacity=".16">
          <path d="M37 297H384M46 305V289M374 305V289M210 58V68M205 63H215" />
        </g>
        <path
          d={outline}
          fill="#b2c6c5"
          fillOpacity=".035"
          stroke="#b8d0cf"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <g
          clipPath={`url(#${id}-clip)`}
          stroke="#94b8bb"
          fill="none"
          strokeWidth=".7"
          opacity=".55"
        >
          {Array.from({ length: 13 }, (_, i) => (
            <path key={i} d={`M${151 + i * 10} 184 Q${174 + i * 8} 217 ${147 + i * 10} 249`} />
          ))}
          <path d="M66 247 Q155 235 199 212 Q246 197 292 205M184 244L177 268L170 288M238 244L246 267L243 289M273 241L291 266L286 286" />
          {Array.from({ length: 22 }, (_, i) => (
            <path
              key={'v' + i}
              d={`M${94 + i * 8} ${240 - Math.sin((i / 22) * Math.PI) * 30}l-2 -6m2 6l2 5`}
            />
          ))}
        </g>
        <text x="36" y="48" fill="#a8bfbe" fontSize="10" fontFamily="monospace" letterSpacing="2">
          类群轮廓示意
        </text>
        <text x="36" y="325" fill="#829ba5" fontSize="10">
          {clade || '恐龙'} · 原创类群示意，非标本复原
        </text>
      </svg>
      <figcaption>
        <span>暂无可用图源</span>
        <span>类群示意 · 不用于种级鉴定</span>
      </figcaption>
    </figure>
  );
}
