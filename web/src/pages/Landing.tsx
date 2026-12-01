import { Link } from "react-router-dom";
import { ArrowRight, Check, ChevronDown, Minus, Plus, ShieldCheck } from "lucide-react";
import { Brand, BrandMark } from "@/components/Brand";
import { RoiCalculator } from "@/components/RoiCalculator";
import { NICHES } from "@shared/niches";
import { cn } from "@/lib/cn";
import { usePageTitle } from "@/lib/hooks";

const COORDINATES = "25°25'S · 49°16'W";

const HERO_STUDENTS = [
  {
    name: "Marina Sampaio",
    plan: "Mensal · R$ 289",
    days: "há 23 dias sem vir",
    value: "R$ 289",
    tone: "danger",
    script:
      "Oi, Marina. Aqui é da Movimento. Notei que você não aparece desde o dia 2 — está tudo bem? Seu horário de terça, 19h, segue aberto e eu consigo segurar sua vaga até sexta.",
  },
  {
    name: "Rafael Toledo",
    plan: "Trimestral · R$ 249",
    days: "há 17 dias sem vir",
    value: "R$ 249",
    tone: "warn",
    script: "",
  },
  {
    name: "Camila Okabe",
    plan: "Mensal · R$ 189",
    days: "há 12 dias sem vir",
    value: "R$ 189",
    tone: "warn",
    script: "",
  },
] as const;

const SCORE_STYLE = {
  danger: "border-danger-500/30 bg-danger-50 text-danger-700",
  warn: "border-warn-500/30 bg-warn-50 text-warn-700",
};

export function Landing() {
  usePageTitle(null);

  return (
    <div className="bg-ink-50 text-ink-900">
      {/* ------------------------------------------------------------ */}
      {/* Hero — breu, carta náutica e o farol à direita                */}
      {/* ------------------------------------------------------------ */}
      <section className="chart-grid relative overflow-hidden bg-ink-900 text-ink-50">
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-ink-900 to-transparent"
          aria-hidden="true"
        />

        <header className="relative z-20 mx-auto flex h-20 w-full max-w-[1180px] items-center justify-between px-6 lg:px-10">
          <Link to="/" aria-label="Farol Amigo — página inicial">
            <Brand tone="bone" size="md" />
          </Link>

          <nav
            className="hidden items-center gap-8 font-mono text-[10px] uppercase tracking-[0.16em] text-ink-300 md:flex"
            aria-label="Seções"
          >
            <a href="#problema" className="transition-colors hover:text-ink-50">
              O problema
            </a>
            <a href="#como-funciona" className="transition-colors hover:text-ink-50">
              Como funciona
            </a>
            <a href="#preco" className="transition-colors hover:text-ink-50">
              Preço
            </a>
            <a href="#perguntas" className="transition-colors hover:text-ink-50">
              Perguntas
            </a>
          </nav>

          <Link to="/entrar" className="btn btn-primary btn-sm">
            Ver demonstração
            <ArrowRight size={13} aria-hidden="true" />
          </Link>
        </header>

        <div className="relative z-10 mx-auto grid w-full max-w-[1180px] grid-cols-1 gap-x-8 px-6 pb-14 pt-8 lg:grid-cols-12 lg:px-10 lg:pb-20 lg:pt-12">
          {/* Coluna editorial */}
          <div className="animate-rise col-span-1 lg:col-span-7">
            <p className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-beam-300">
              <span className="h-1.5 w-1.5 rounded-full bg-beam-500" aria-hidden="true" />
              {NICHES.academia.landing.eyebrow}
            </p>

            <h1 className="mt-6 max-w-[660px] font-display text-[46px] font-medium leading-[0.98] tracking-[-0.025em] text-ink-50 sm:text-[56px] lg:text-[66px]">
              Toda segunda, 7h, os 5 alunos que você{" "}
              <em className="italic text-beam-300">precisa ligar</em>.
            </h1>

            <div className="mt-6 h-[2px] w-24 bg-beam-500/90" aria-hidden="true" />

            <p className="mt-6 max-w-[560px] text-[14px] leading-[1.75] text-ink-200 sm:text-[15px]">
              {NICHES.academia.landing.support}
            </p>

            <p className="mt-4 max-w-[540px] font-mono text-[10px] uppercase leading-relaxed tracking-[0.12em] text-ink-400">
              Sem trocar de sistema. Sem treinar equipe. Sem mandar mensagem para ninguém.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link to="/entrar" className="btn btn-primary h-11 px-5 text-[13px]">
                Ver demonstração
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
              <a
                href="#como-funciona"
                className="btn h-11 border border-ink-50/20 bg-transparent px-5 text-[13px] text-ink-100 transition-colors hover:border-ink-50/40 hover:bg-white/[0.04]"
              >
                Como funciona
                <ChevronDown size={14} aria-hidden="true" />
              </a>
            </div>

            {/* Cartão de papel: o e-mail de segunda */}
            <EmailCard />
          </div>

          {/* Farol */}
          <div className="relative col-span-1 mt-14 min-h-[420px] lg:col-span-5 lg:mt-0 lg:min-h-[620px]">
            <Lighthouse />
          </div>
        </div>

        {/* Faixa de coordenadas */}
        <div className="relative z-10 border-t border-ink-50/10">
          <div className="mx-auto grid w-full max-w-[1180px] grid-cols-1 gap-px px-6 sm:grid-cols-3 lg:px-10">
            {[
              [COORDINATES, "Curitiba"],
              ["Base sincronizada", "segunda, 07:00"],
              ["5 nomes por semana", "os que importam"],
            ].map(([primary, secondary]) => (
              <div
                key={primary}
                className="flex flex-wrap items-baseline gap-x-2 border-b border-ink-50/10 py-4 last:border-b-0 sm:border-b-0 sm:border-r sm:border-ink-50/10 sm:px-5 sm:first:pl-0 sm:last:border-r-0"
              >
                <span className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-ink-200">
                  {primary}
                </span>
                <span className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-ink-400">
                  — {secondary}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ */}
      {/* 01 — O problema                                               */}
      {/* ------------------------------------------------------------ */}
      <section id="problema" className="scroll-mt-16 bg-[#FFFDF8] py-20 lg:py-28">
        <div className="mx-auto w-full max-w-[1180px] px-6 lg:px-10">
          <SectionRule number="01" label="O problema" />

          <div className="mt-8 grid gap-8 lg:grid-cols-12 lg:gap-8">
            <h2 className="col-span-1 font-display text-[38px] font-medium leading-[1.05] tracking-[-0.025em] text-ink-900 lg:col-span-8 lg:text-[52px]">
              O aluno raramente cancela.
              <span className="block italic text-ink-600">Ele só para de vir.</span>
            </h2>
            <p className="col-span-1 max-w-[300px] self-end border-l border-ink-100 pl-5 text-[12.5px] leading-relaxed text-ink-500 lg:col-span-4 lg:justify-self-end">
              A planilha continua cheia. A catraca continua girando menos. O cancelamento aparece
              meses depois da decisão.
            </p>
          </div>

          <div className="mt-16 grid gap-10 md:grid-cols-3 md:gap-8">
            {[
              {
                number: "2–3 meses",
                unit: "pagando sem aparecer",
                title: "Ele continua pagando.",
                body:
                  "Dois, três meses no cartão, até a fatura falhar. A vaga fica vazia e o caixa parece saudável.",
              },
              {
                number: "42",
                unit: "relatórios e nenhuma ligação",
                title: "O sistema mostra 42 relatórios.",
                body:
                  "Nenhum deles diz: ligue para a Marina hoje. Relatório é passado; ligação é decisão.",
              },
              {
                number: "5×",
                unit: "mais caro repor do que reter",
                title: "Quando o dono descobre, já perdeu.",
                body:
                  "O aluno já contou para três amigos que “largou a academia”, e a reposição custa 5× mais que a retenção.",
              },
            ].map((item, index) => (
              <article
                key={item.number}
                className={
                  index === 1
                    ? "border-t border-ink-200 pt-6 md:mt-10"
                    : index === 2
                      ? "border-t border-ink-200 pt-6 md:mt-20"
                      : "border-t border-ink-200 pt-6"
                }
              >
                <p className="font-display text-[44px] font-medium leading-none tracking-[-0.03em] text-ink-900 tabular-nums">
                  {item.number}
                </p>
                <p className="mt-2 font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink-500">
                  {item.unit}
                </p>
                <h3 className="mt-7 font-display text-[20px] font-medium leading-snug text-ink-900">
                  {item.title}
                </h3>
                <p className="mt-2 max-w-[320px] text-[12.5px] leading-relaxed text-ink-600">
                  {item.body}
                </p>
              </article>
            ))}
          </div>

          <div className="mt-20 grid gap-5 border-y border-ink-100 py-6 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-10">
            <div>
              <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink-500">
                Em operação nos primeiros pilotos
              </p>
              <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.14em] text-ink-500">
                números ilustrativos
              </p>
            </div>
            <p className="max-w-[720px] text-[13px] leading-relaxed text-ink-600">
              A lista priorizada apontou, em média, de 3 a 5 alunos por semana que o dono não sabia
              que estavam saindo. Números definitivos serão publicados ao fim do primeiro ciclo de
              90 dias.
            </p>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ */}
      {/* 02 — Como funciona                                            */}
      {/* ------------------------------------------------------------ */}
      <section
        id="como-funciona"
        className="scroll-mt-16 border-y border-ink-100 bg-ink-50 py-20 lg:py-28"
      >
        <div className="mx-auto w-full max-w-[1180px] px-6 lg:px-10">
          <div className="grid gap-8 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-beam-700">
                02 <span className="mx-2 text-ink-300">—</span> Como funciona
              </p>
              <h2 className="mt-5 font-display text-[36px] font-medium leading-[1.05] tracking-[-0.025em] text-ink-900 lg:text-[44px]">
                Da planilha à ligação,
                <span className="block italic text-ink-600">em três passos.</span>
              </h2>
              <p className="mt-5 max-w-[300px] text-[12.5px] leading-relaxed text-ink-500">
                Nada de integração, senha de ERP ou treinamento longo. O Farol trabalha ao lado do
                que você já usa.
              </p>
            </div>

            <div className="grid gap-8 sm:grid-cols-3 lg:col-span-8 lg:gap-6">
              {[
                {
                  number: "01",
                  title: "Importação em 48 horas",
                  body: "CSV do seu sistema. Alunos, frequência de 90 dias, pagamentos. Nenhuma integração, nenhuma senha, nenhuma migração.",
                },
                {
                  number: "02",
                  title: "Seis sinais, um motivo",
                  body: "Dias sem aparecer, queda de frequência, atraso, tempo de casa, troca de horário, avaliação vencida. Você vê por que cada nome está lá.",
                },
                {
                  number: "03",
                  title: "A rotina",
                  body: "Segunda 7h o e-mail chega. Alguém liga ou abre a mensagem pronta no WhatsApp — e envia do próprio número. Registra o que aconteceu em um clique. Quinze minutos por semana.",
                },
              ].map((step, index) => (
                <article
                  key={step.number}
                  className={
                    index === 1
                      ? "border-l border-ink-200 pl-5 sm:mt-10"
                      : index === 2
                        ? "border-l border-ink-200 pl-5 sm:mt-20"
                        : "border-l border-ink-200 pl-5"
                  }
                >
                  <p className="font-mono text-[10px] tracking-[0.16em] text-beam-700">
                    {step.number}
                  </p>
                  <h3 className="mt-4 font-display text-[21px] font-medium leading-snug text-ink-900">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-[12.5px] leading-relaxed text-ink-600">{step.body}</p>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ */}
      {/* 03 — O que não é                                              */}
      {/* ------------------------------------------------------------ */}
      <section className="bg-[#FFFDF8] py-20 lg:py-28">
        <div className="mx-auto grid w-full max-w-[1180px] gap-10 px-6 lg:grid-cols-12 lg:px-10">
          <div className="lg:col-span-4">
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-beam-700">
              03 <span className="mx-2 text-ink-300">—</span> O que não é
            </p>
            <h2 className="mt-5 font-display text-[36px] font-medium leading-[1.05] tracking-[-0.025em] text-ink-900 lg:text-[44px]">
              Ferramenta pequena.
              <span className="block italic text-ink-600">Decisão grande.</span>
            </h2>
          </div>

          <ul className="lg:col-span-8">
            {[
              {
                title: "Não é ERP.",
                body: "Não substitui, não compete, não migra nada.",
              },
              {
                title: "Não é dashboard.",
                body: "Você não vai explorar gráficos. Vai executar uma lista.",
              },
              {
                title: "Não manda mensagem para o aluno.",
                body: "Quem fala é você, do seu jeito.",
              },
            ].map((item) => (
              <li
                key={item.title}
                className="grid grid-cols-[28px_minmax(0,1fr)] items-baseline gap-4 border-b border-ink-100 py-6 first:border-t"
              >
                <span className="font-display text-[24px] font-light leading-none text-ink-300" aria-hidden="true">
                  ×
                </span>
                <div>
                  <h3 className="font-display text-[22px] font-medium leading-snug text-ink-900">
                    {item.title}
                  </h3>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-ink-600">{item.body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ------------------------------------------------------------ */}
      {/* 04 — Preço                                                    */}
      {/* ------------------------------------------------------------ */}
      <section
        id="preco"
        className="scroll-mt-16 border-y border-ink-100 bg-ink-50 py-20 lg:py-28"
      >
        <div className="mx-auto w-full max-w-[1000px] px-6 lg:px-10">
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-beam-700">
            04 <span className="mx-2 text-ink-300">—</span> Preço
          </p>
          <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-end">
            <h2 className="font-display text-[36px] font-medium leading-[1.05] tracking-[-0.025em] text-ink-900 lg:text-[46px]">
              Recuperar um ou dois alunos
              <span className="block italic text-ink-600">paga o plano.</span>
            </h2>
            <p className="text-[12.5px] leading-relaxed text-ink-500 lg:pb-1">
              Sem taxa de sucesso, sem contrato de fidelidade. Você paga pelo radar, não pela
              promessa.
            </p>
          </div>

          <div className="mt-12 grid gap-6 md:grid-cols-2">
            <article className="card flex flex-col p-7">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-[22px] font-medium text-ink-900">Essencial</h3>
                <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-ink-500">
                  1 unidade
                </span>
              </div>
              <div className="mt-8 flex items-baseline gap-2">
                <span className="font-display text-[52px] font-medium leading-none tracking-[-0.03em] text-ink-900">
                  R$ 297
                </span>
                <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-500">
                  /mês
                </span>
              </div>
              <p className="mt-3 text-[12.5px] text-ink-500">Uma academia, uma equipe, uma fila.</p>
              <ul className="mt-7 flex-1 space-y-2.5 border-t border-ink-100 pt-5 text-[12px] text-ink-600">
                {[
                  "Fila de ligação toda segunda, 7h",
                  "Roteiro por aluno e motivo explicado",
                  "Registro de retorno em um clique",
                  "Importação de CSV em 48 horas",
                ].map((feature) => (
                  <li key={feature} className="flex items-start gap-2">
                    <Check size={13} className="mt-0.5 shrink-0 text-brand-600" aria-hidden="true" />
                    {feature}
                  </li>
                ))}
              </ul>
              <Link to="/entrar" className="btn btn-outline mt-8 w-full">
                Ver demonstração
              </Link>
            </article>

            <article className="relative flex flex-col rounded-card border border-brand-600 bg-[#FFFDF8] p-7">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-[22px] font-medium text-ink-900">Rede</h3>
                <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-brand-700">
                  3+ unidades
                </span>
              </div>
              <div className="mt-8 flex items-baseline gap-2">
                <span className="font-display text-[52px] font-medium leading-none tracking-[-0.03em] text-ink-900">
                  R$ 247
                </span>
                <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-500">
                  /unidade/mês
                </span>
              </div>
              <p className="mt-3 text-[12.5px] text-ink-500">Para quem precisa ver a rede inteira.</p>
              <ul className="mt-7 flex-1 space-y-2.5 border-t border-ink-100 pt-5 text-[12px] text-ink-600">
                {[
                  "Tudo do Essencial",
                  "Consolidação de 3+ unidades",
                  "Comparativo de evasão entre unidades",
                  "Implantação prioritária",
                ].map((feature) => (
                  <li key={feature} className="flex items-start gap-2">
                    <Check size={13} className="mt-0.5 shrink-0 text-brand-600" aria-hidden="true" />
                    {feature}
                  </li>
                ))}
              </ul>
              <Link to="/entrar" className="btn btn-primary mt-8 w-full">
                Ver demonstração
              </Link>
            </article>
          </div>

          <RoiCalculator />

          <div className="mt-6 grid border-y border-ink-100 sm:grid-cols-2 sm:divide-x sm:divide-ink-100">
            <div className="py-5 sm:pr-8">
              <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-ink-500">
                Implantação
              </p>
              <p className="mt-1.5 font-display text-[20px] text-ink-900">
                R$ 490
                <span className="ml-2 font-sans text-[11.5px] text-ink-500">
                  · grátis no plano anual
                </span>
              </p>
            </div>
            <div className="border-t border-ink-100 py-5 sm:border-t-0 sm:pl-8">
              <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-ink-500">
                Diagnóstico avulso
              </p>
              <p className="mt-1.5 font-display text-[20px] text-ink-900">R$ 1.200</p>
            </div>
          </div>

          <div className="mt-6 flex flex-col gap-4 border border-brand-200 bg-brand-50/60 p-5 sm:flex-row sm:items-start">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center border border-brand-200 bg-[#FFFDF8] text-brand-700">
              <ShieldCheck size={17} aria-hidden="true" />
            </span>
            <div>
              <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-brand-800">
                Garantia de 30 dias
              </p>
              <p className="mt-1.5 max-w-[720px] text-[12.5px] leading-relaxed text-ink-600">
                Se o Farol Amigo não identificar alunos em risco cuja mensalidade somada supere o
                valor da assinatura, você não paga.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ */}
      {/* 05 — Perguntas                                                */}
      {/* ------------------------------------------------------------ */}
      <section id="perguntas" className="scroll-mt-16 bg-[#FFFDF8] py-20 lg:py-28">
        <div className="mx-auto grid w-full max-w-[1000px] gap-10 px-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:px-10">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-beam-700">
              05 <span className="mx-2 text-ink-300">—</span> Perguntas
            </p>
            <h2 className="mt-5 font-display text-[36px] font-medium leading-[1.05] tracking-[-0.025em] text-ink-900 lg:text-[42px]">
              O que costumam
              <span className="block italic text-ink-600">perguntar.</span>
            </h2>
          </div>

          <div className="border-t border-ink-200">
            {[
              {
                question: "“Meu sistema já mostra quem não vem há 15 dias.”",
                answer:
                  "Mostra 40 nomes sem ordem. O Farol mostra 5 na ordem certa, com o que falar.",
              },
              {
                question: "“Preciso trocar de sistema?”",
                answer: "Não. Funciona ao lado do que você já usa.",
              },
              {
                question: "“Meus dados ficam seguros?”",
                answer:
                  "Isolamento por academia, criptografia em trânsito, contrato de tratamento. Você é o controlador; o Farol é o operador.",
              },
              {
                question: "“Minha equipe vai usar?”",
                answer: "Recebe o e-mail, faz a ligação, marca o resultado.",
              },
              {
                question: "“Preciso de catraca?”",
                answer: "Não. Catraca, lista de papel ou chamada no app servem.",
              },
            ].map((item) => (
              <details key={item.question} className="group border-b border-ink-100">
                <summary className="flex cursor-pointer list-none items-baseline justify-between gap-6 py-5 [&::-webkit-details-marker]:hidden">
                  <span className="font-display text-[20px] font-medium leading-snug text-ink-900">
                    {item.question}
                  </span>
                  <span className="shrink-0 text-ink-400" aria-hidden="true">
                    <Plus size={15} className="group-open:hidden" />
                    <Minus size={15} className="hidden group-open:block" />
                  </span>
                </summary>
                <p className="max-w-[620px] pb-5 text-[12.5px] leading-relaxed text-ink-600">
                  {item.answer}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ */}
      {/* CTA final                                                     */}
      {/* ------------------------------------------------------------ */}
      <section className="relative overflow-hidden bg-brand-800 py-20 text-ink-50 lg:py-24">
        <div
          className="chart-grid pointer-events-none absolute inset-0 opacity-40"
          aria-hidden="true"
        />
        <BrandMark
          className="pointer-events-none absolute -right-16 -top-16 h-[380px] w-[380px] opacity-[0.08] sm:-right-8 lg:right-10"
          tone="bone"
        />
        <div
          className="pointer-events-none absolute right-0 top-1/2 h-[420px] w-[55%] -translate-y-1/2 bg-[radial-gradient(ellipse_at_70%_50%,rgba(229,166,60,0.22),transparent_68%)]"
          aria-hidden="true"
        />
        <div className="relative mx-auto w-full max-w-[1180px] px-6 lg:px-10">
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-beam-300">
            {COORDINATES} · LUZ ACESA
          </p>
          <div className="mt-6 grid gap-10 lg:grid-cols-12 lg:items-end">
            <h2 className="col-span-1 font-display text-[38px] font-medium leading-[1.03] tracking-[-0.025em] lg:col-span-8 lg:text-[54px]">
              Quem você deveria ter ligado
              <span className="block italic text-beam-200">na semana passada?</span>
            </h2>
            <div className="col-span-1 lg:col-span-4 lg:justify-self-end">
              <p className="text-[13px] leading-relaxed text-brand-100">
                O Farol Amigo responde toda segunda, às 7h.
              </p>
              <Link to="/entrar" className="btn btn-beam mt-5 h-11 px-5 text-[13px]">
                Ver demonstração
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-ink-50/10 bg-ink-950 py-12 text-ink-400">
        <div className="mx-auto grid w-full max-w-[1180px] gap-10 px-6 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr] lg:px-10">
          <div>
            <Link to="/" aria-label="Farol Amigo — página inicial">
              <Brand tone="bone" size="md" />
            </Link>
            <p className="mt-5 max-w-[290px] text-[11.5px] leading-relaxed">
              {NICHES.academia.landing.footer} Um farol de bairro: avisa da pedra antes do
              naufrágio.
            </p>
            <p className="mt-4 font-mono text-[9px] uppercase tracking-[0.16em] text-ink-400">
              {COORDINATES} — Curitiba
            </p>
          </div>
          <div>
            <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink-400">Produto</p>
            <ul className="mt-3 space-y-2 text-[11.5px]">
              <li>
                <a href="#problema" className="transition-colors hover:text-ink-50">
                  O problema
                </a>
              </li>
              <li>
                <a href="#como-funciona" className="transition-colors hover:text-ink-50">
                  Como funciona
                </a>
              </li>
              <li>
                <a href="#preco" className="transition-colors hover:text-ink-50">
                  Preço
                </a>
              </li>
              <li>
                <a href="#perguntas" className="transition-colors hover:text-ink-50">
                  Perguntas
                </a>
              </li>
            </ul>
          </div>
          <div>
            <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-ink-400">
              Demonstração
            </p>
            <ul className="mt-3 space-y-2 text-[11.5px]">
              <li>
                <Link to="/entrar" className="transition-colors hover:text-ink-50">
                  Entrar no produto
                </Link>
              </li>
              <li>
                <Link to="/app" className="transition-colors hover:text-ink-50">
                  Abrir a fila de hoje
                </Link>
              </li>
            </ul>
          </div>
        </div>
        <div className="mx-auto mt-10 flex w-full max-w-[1180px] flex-col gap-2 border-t border-ink-50/10 px-6 pt-5 font-mono text-[9px] uppercase tracking-[0.12em] sm:flex-row sm:items-center sm:justify-between lg:px-10">
          <p>© 2026 Farol Amigo</p>
          <p className="text-ink-400">Dados fictícios de demonstração.</p>
        </div>
      </footer>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Peças da landing                                                    */
/* ------------------------------------------------------------------ */

function SectionRule({ number, label }: { number: string; label: string }) {
  return (
    <div className="flex items-center gap-4">
      <span className="font-mono text-[10px] tracking-[0.2em] text-beam-700">{number}</span>
      <span className="h-px flex-1 bg-ink-100" aria-hidden="true" />
      <span className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-ink-500">
        {label}
      </span>
    </div>
  );
}

function Lighthouse() {
  return (
    <div className="relative flex h-full items-center justify-center">
      {/* cone de luz */}
      <div
        className="animate-beam pointer-events-none absolute left-1/2 top-1/2 h-[300px] w-[560px] -translate-y-1/2 bg-[radial-gradient(ellipse_at_18%_50%,rgba(229,166,60,0.3),rgba(229,166,60,0.06)_42%,transparent_70%)] sm:h-[340px] sm:w-[680px]"
        style={{ transform: "translate(-8%, -50%) rotate(-4deg)" }}
        aria-hidden="true"
      />

      {/* círculos de carta náutica */}
      <div
        className="pointer-events-none absolute left-1/2 top-1/2 h-[360px] w-[360px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-ink-50/[0.07] sm:h-[460px] sm:w-[460px]"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute left-1/2 top-1/2 h-[250px] w-[250px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-ink-50/[0.09] sm:h-[330px] sm:w-[330px]"
        aria-hidden="true"
      />

      <div className="relative z-10 flex flex-col items-center">
        <BrandMark className="h-[168px] w-[168px] sm:h-[210px] sm:w-[210px] lg:h-[230px] lg:w-[230px]" tone="bone" animated />
        <p className="mt-4 font-mono text-[9px] uppercase tracking-[0.28em] text-ink-400">
          farol de bairro
        </p>
        <div className="mt-2 h-px w-16 bg-beam-500/50" aria-hidden="true" />
      </div>

      <div className="absolute bottom-2 left-0 font-mono text-[8.5px] uppercase leading-relaxed tracking-[0.18em] text-ink-400">
        <p>luz âmbar</p>
        <p className="mt-1 text-ink-300">5 nomes · 1 lista</p>
      </div>
      <div className="absolute right-0 top-2 text-right font-mono text-[8.5px] uppercase leading-relaxed tracking-[0.18em] text-ink-400">
        <p>{COORDINATES}</p>
        <p className="mt-1 text-ink-300">segunda · 07:00</p>
      </div>
    </div>
  );
}

function EmailCard() {
  return (
    <div className="relative mt-12 max-w-[540px]">
      <div className="relative border border-ink-100 bg-[#FFFDF8] text-ink-900 shadow-card">
        <div className="flex items-center justify-between gap-3 border-b border-ink-100 px-5 py-3">
          <span className="inline-flex items-center gap-2 font-mono text-[8.5px] uppercase tracking-[0.16em] text-ink-500">
            <BrandMark className="h-4 w-4" />
            e-mail de segunda
          </span>
          <span className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-500">
            07:00 · Curitiba
          </span>
        </div>

        <div className="px-5 pb-4 pt-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-mono text-[8.5px] uppercase tracking-[0.14em] text-ink-500">
                segunda-feira, 23 de novembro
              </p>
              <h2 className="mt-2 font-display text-[25px] font-medium leading-none tracking-[-0.02em] text-ink-900">
                5 alunos para ligar hoje
              </h2>
            </div>
            <p className="border border-beam-300 bg-[#FFFDF8] px-2 py-1 font-mono text-[9.5px] font-medium tracking-[0.02em] text-beam-700 tabular-nums">
              R$ 4.310 em jogo
            </p>
          </div>
          <p className="mt-2 text-[10.5px] text-ink-500">
            Academia Movimento · ordenado por risco × valor
          </p>
        </div>

        <div className="border-t border-ink-100">
          {HERO_STUDENTS.map((student, index) => (
            <div
              key={student.name}
              className="border-b border-ink-100 px-5 py-3.5 last:border-b-0"
            >
              <div className="flex items-center gap-3">
                <span className="font-mono text-[9.5px] text-ink-500 tabular-nums">
                  0{index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-[13px] font-semibold text-ink-900">
                      {student.name}
                    </p>
                    <span
                      className={cn(
                        "border px-1 py-px font-mono text-[8.5px] tabular-nums",
                        SCORE_STYLE[student.tone as keyof typeof SCORE_STYLE],
                      )}
                    >
                      {index === 0 ? "86" : index === 1 ? "74" : "68"}
                    </span>
                  </div>
                  <p className="truncate text-[10.5px] text-ink-500">
                    {student.plan} · {student.days}
                  </p>
                </div>
                <span className="font-mono text-[10px] text-beam-700 tabular-nums">
                  {student.value}
                </span>
              </div>

              {index === 0 ? (
                <div className="mt-3 border-l-2 border-beam-500/50 bg-ink-50 px-3 py-2.5">
                  <p className="font-mono text-[8px] uppercase tracking-[0.16em] text-ink-500">
                    roteiro de ligação · 1 de 5
                  </p>
                  <p className="mt-1.5 font-display text-[13px] italic leading-relaxed text-ink-700">
                    {student.script}
                  </p>
                </div>
              ) : null}
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between gap-3 px-5 py-3">
          <p className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-ink-500">
            exemplo · nomes fictícios
          </p>
          <span className="inline-flex items-center gap-1 font-mono text-[9px] uppercase tracking-[0.1em] text-brand-700">
            abrir fila
            <ArrowRight size={10} aria-hidden="true" />
          </span>
        </div>
      </div>
      <p className="mt-3 font-mono text-[8.5px] uppercase leading-relaxed tracking-[0.14em] text-ink-500">
        o produto inteiro cabe em um e-mail que chega pronto
      </p>
    </div>
  );
}
