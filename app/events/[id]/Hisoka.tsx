/** 커뮤니티에서 가장 많이 알려진 날짜별 티켓 사용 수 (6일, 30장) */
const PLAN = [3, 3, 4, 5, 5, 10];

/** 리그 오브 히어로즈 티켓을 아꼈다가 막판에 몰아 쓰는 "히소카" 전략 */
export function Hisoka() {
  return (
    <section>
      <h2 className="section-title">히소카 전략</h2>
      <div className="panel glass evd-hisoka">
        <div>
          <h3>날짜별 티켓 사용 예</h3>
          <div className="evd-plan">
            {PLAN.map((n, i) => (
              <span key={i}>
                {i + 1}일차
                <b>{n}장</b>
              </span>
            ))}
          </div>
          <p className="evd-source">메인 스테이지 6일 동안 30장. 그대로 따르기보다 상대가 쉬워 보이면 아이템을 아끼는 식으로 유연하게 운용한다.</p>
        </div>
        <div>
          <h3>주의할 점</h3>
          <ul>
            <li>히소카끼리 만나면 서로 착순을 나눠 가져 점수가 깎인다.</li>
            <li>마지막 날 아이템이 떨어진 뒤의 경기에서 미끄러지기 쉽다.</li>
            <li>같은 점수면 먼저 달성한 사람이 순위에서 앞서므로, 랭킹을 노린다면 무작정 늦추는 것이 답은 아니다.</li>
            <li>랭킹 상위권이나, 육성이 약한데 플래티넘 4가 꼭 필요한 경우가 아니라면 굳이 할 필요는 없다.</li>
          </ul>
        </div>
      </div>
    </section>
  );
}
