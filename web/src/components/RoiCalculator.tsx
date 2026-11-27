import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Calculator } from "lucide-react";
import { formatBRL, formatNumber } from "@/lib/format";

const PLAN_MONTHLY = 297;

function Slider({
  id,
  label,
  value,
  display,
  min,
  max,
  step,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  display: string;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-[11.5px] font-medium text-ink-700">
          {label}
        </label>
        <span className="font-mono text-[11px] font-medium text-ink-900 tabular-nums">
          {display}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="mt-2 w-full cursor-pointer accent-[#1f6256]"
      />
    </div>
  );
}

/**
 * Calculadora pública de exposição. Usa apenas os números que o visitante
 * informa e o preço público do Essencial. Não promete taxa de recuperação:
 * mostra quantos alunos precisam voltar para o plano se pagar.
 */
export function RoiCalculator() {
  const [students, setStudents] = useState(400);
  const [ticket, setTicket] = useState(149);
  const [churn, setChurn] = useState(4);

  const lostStudents = (students * churn) / 100;
  const lostRevenue = lostStudents * ticket;
  const studentsToPay = ticket > 0 ? Math.ceil(PLAN_MONTHLY / ticket) : 0;
  const coveragePct = ticket > 0 ? Math.min(100, Math.round((ticket / PLAN_MONTHLY) * 100)) : 0;

  return (
    <section className="mt-12 border border-ink-200 bg-[#FFFDF8] p-5 sm:p-7">
      <div className="grid gap-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-10">
        <div>
          <p className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.16em] text-beam-700">
            <Calculator size={12} aria-hidden="true" />
            Faça a conta com a sua base
          </p>
          <h3 className="mt-2 font-display text-[26px] font-medium leading-tight tracking-[-0.02em] text-ink-900">
            Quanto sai pela porta antes de você perceber?
          </h3>
          <p className="mt-2 text-[12px] leading-relaxed text-ink-500">
            Ajuste os três números da sua operação. A simulação usa o plano Essencial
            (R$ 297/mês) e não promete taxa de recuperação.
          </p>

          <div className="mt-5 space-y-4">
            <Slider
              id="roi-students"
              label="Alunos ativos"
              value={students}
              display={formatNumber(students)}
              min={50}
              max={2000}
              step={50}
              onChange={setStudents}
            />
            <Slider
              id="roi-ticket"
              label="Mensalidade média"
              value={ticket}
              display={formatBRL(ticket * 100)}
              min={50}
              max={500}
              step={10}
              onChange={setTicket}
            />
            <Slider
              id="roi-churn"
              label="Churn mensal"
              value={churn}
              display={`${churn.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`}
              min={1}
              max={10}
              step={0.5}
              onChange={setChurn}
            />
          </div>
        </div>

        <div className="flex flex-col justify-between border border-ink-100 bg-ink-50 p-5">
          <div>
            <p className="font-mono text-[8.5px] uppercase tracking-[0.16em] text-ink-500">
              Sua base hoje
            </p>
            <div className="mt-3 grid grid-cols-2 gap-4">
              <div>
                <p className="text-[10.5px] text-ink-500">Alunos perdidos/mês</p>
                <p className="mt-1 font-display text-[30px] font-medium leading-none text-danger-700 tabular-nums">
                  {lostStudents.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}
                </p>
              </div>
              <div>
                <p className="text-[10.5px] text-ink-500">Receita perdida/mês</p>
                <p className="mt-1 font-display text-[30px] font-medium leading-none text-danger-700 tabular-nums">
                  {formatBRL(lostRevenue * 100)}
                </p>
              </div>
            </div>

            <div className="mt-5 border-t border-ink-200 pt-4">
              <p className="text-[11.5px] leading-relaxed text-ink-600">
                O Farol custa <strong className="text-ink-900">R$ 297/mês</strong>. Com a sua
                mensalidade média,{" "}
                <strong className="text-ink-900">
                  {studentsToPay} {studentsToPay === 1 ? "aluno recuperado" : "alunos recuperados"}
                </strong>{" "}
                no mês já pagam o plano.
              </p>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-ink-200">
                <div
                  className="h-full rounded-full bg-brand-600"
                  style={{ width: `${coveragePct}%` }}
                />
              </div>
              <p className="mt-1.5 font-mono text-[8.5px] uppercase tracking-[0.1em] text-ink-500">
                Um aluno cobre {coveragePct}% do plano
              </p>
            </div>
          </div>

          <Link to="/entrar" className="btn btn-primary mt-5 w-full">
            Ver a fila com meus números
            <ArrowRight size={13} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
