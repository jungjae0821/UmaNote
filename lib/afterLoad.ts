/**
 * 첫 화면을 다 받은 뒤(window load)에 실행한다. 소리처럼 급하지 않은 파일이 첫 그림과 회선을 나눠 쓰지 않게 한다.
 * 이미 다 받았으면 바로 실행한다. 돌려주는 함수를 부르면 기다리던 것을 취소한다
 */
export function afterLoad(fn: () => void): () => void {
  if (document.readyState === "complete") {
    fn();
    return () => {};
  }
  const run = () => fn();
  window.addEventListener("load", run, { once: true });
  return () => window.removeEventListener("load", run);
}
