import { AccessGate } from "@/components/AccessGate";
import { BearImage } from "@/components/BearImage";

export default function HomePage() {
  return (
    <main className="landing-page">
      <section className="landing-shell">
        <div className="landing-copy">
          <p className="landing-kicker">AI 动态饮食助手 NutriChat</p>
          <h1>计划赶不上变化，但 NutriChat 赶得上你。</h1>
          <p>
            无论是按计划进食，还是应对突发社交，NutriChat 都能一键切换，让饮食管理无缝融入你的真实生活。
          </p>

          <div className="landing-actions">
            <span className="landing-secondary">建档 · 计划 · 动态调整</span>
          </div>

          <AccessGate />

          <div className="landing-metrics">
            <div>
              <strong>极简流程</strong>
              <span>建档 / 生成 / 调整</span>
            </div>
            <div>
              <strong>AI 实时智选</strong>
              <span>结合日常菜谱库给出可落地建议</span>
            </div>
            <div>
              <strong>即刻体验</strong>
              <span>适合课程展示与产品原型演示</span>
            </div>
          </div>
        </div>

        <div className="landing-visual">
          <div className="bear-original-card">
            <BearImage />
          </div>

          <div className="landing-note">
            <span>今日推荐</span>
            <strong>清爽高蛋白食堂组合</strong>
            <p>鸡胸肉或清蒸鱼，搭配双份蔬菜和半份主食，简单但很稳。</p>
            <i className="note-tail" aria-hidden="true" />
          </div>
        </div>
      </section>
    </main>
  );
}
