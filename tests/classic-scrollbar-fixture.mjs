// The capture regressions exercise classic scrollbar geometry deliberately.
// Keep that control independent of the site's default scrollbar presentation.
export async function classicScrollbar(page) {
  // An appended override restores the visible scrollbar, but Chromium still
  // calculates vw without the original gutter. Modify declarations in place.
  const previous = await page.evaluate(`(${(() => {
    const sheet = [...document.styleSheets].find(s => s.href?.endsWith('/page.css'));
    const saved = [];
    for (const [index, rule] of [...sheet.cssRules].entries()) {
      if (rule.selectorText === ':root') {
        saved.push([index, rule.style.cssText]);
        rule.style.removeProperty('scrollbar-width');
        rule.style.scrollbarGutter = 'stable';
      }
      if (rule.selectorText === ':root::-webkit-scrollbar') {
        saved.push([index, rule.style.cssText]);
        rule.style.removeProperty('display');
      }
    }
    return saved;
  }).toString()})()`);
  return () => page.evaluate(`(${(saved => {
    const sheet = [...document.styleSheets].find(s => s.href?.endsWith('/page.css'));
    for (const [index, css] of saved) sheet.cssRules[index].style.cssText = css;
  }).toString()})(${JSON.stringify(previous)})`);
}
