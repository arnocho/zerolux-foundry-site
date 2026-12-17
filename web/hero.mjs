// Optional movement, apart from app.mjs so that a failure here leaves every control working.
// The mist layers carry the class "running" only while they are visible, painted and allowed
// to move: the title simply follows it.
import { headline } from './headline.mjs';

const upper = document.querySelector('.hero .mist');
const rotate = headline();
const follow = () => rotate(upper?.classList.contains('running') ?? false);
if (upper) new MutationObserver(follow).observe(upper, { attributeFilter: ['class'] });
follow();
