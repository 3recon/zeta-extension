// Vercel 함수: /api/generate → lib/relay.mjs (D109)
import { handle } from '../lib/relay.mjs';

// Gemini가 늦거나 확장이 다른 모델로 다시 물어도 끊기지 않게 넉넉히 둔다(무료 플랜 최대 300초)
export const config = { maxDuration: 60 };

export default {
  fetch(request) {
    return handle(request, process.env);
  },
};
