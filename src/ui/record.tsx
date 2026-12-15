// The decision record (SPEC.md Sec. 4) in the layout of Sec. 4.1. Every
// table and figure has a number and a source line. Status is a dot and a word.
import type { ComponentChildren } from 'preact';
import type { DecisionRecord, RiskRow } from '../engine/decision';
import type { Risk, RiskDocument } from '../schema/types';
import { Bar, barScale, fraction, LecChart, money, percent, portfolioChart, probability, sourceLine, STATUS_TEXT, StatusText } from './report';

// The estimate basis of Sec. 4.1 item 3. P(event) is P(at least one event).
const BASIS: Readonly<Record<NonNullable<Risk['estimate']>['method'], string>> = {
  'data-derived': 'own data',
  mixed: 'mixed',
  'expert-calibrated': 'expert range',
};

// A table that scrolls on a narrow screen, focusable for the keyboard (WCAG 2.1.1).
function Scroll({ label, children }: { readonly label: string; readonly children: ComponentChildren }) {
  return (
    <div class="table-box" tabIndex={0} role="region" aria-label={label}>
      {children}
    </div>
  );
}

const KIND_TEXT = {
  strategic: 'Strategic',
  operations: 'Operations',
  reporting: 'Reporting',
  compliance: 'Compliance',
} as const;

const names = (doc: RiskDocument, ids: readonly string[]): string => {
  if (ids.length === 0) return 'No option';
  const titles = new Map((doc.responses ?? []).map((option) => [option.id, option.title]));
  return ids.map((id) => `${id} ${titles.get(id) ?? ''}`.trim()).join(', ');
};

// Leaf risks that stay accepted after the decision (Sec. 4 and 8.12 item 4). A risk with
// Accept or a pending decision, and a risk whose options all stay unfunded.
export function residualRisks(doc: RiskDocument, funded: readonly string[]): Risk[] {
  const options = (doc.responses ?? []).filter((option) => option.status === 'candidate' || option.status === 'selected');
  const chosen = options.filter((option) => funded.includes(option.id));
  const reached = (risk: Risk, list: typeof options): boolean =>
    list.some((option) =>
      option.effects.some((effect) =>
        effect.targetKind === 'risk' ? effect.targetId === risk.riskId : (risk.driverLinks ?? []).some((link) => link.driverId === effect.targetId),
      ),
    );
  return doc.risks.filter((risk) => {
    if ((risk.sourceRefs ?? []).length > 0) return false;
    if (risk.onlyWithResponse !== undefined && !funded.includes(risk.onlyWithResponse)) return false;
    if (risk.riskResponseType.includes('Accept') || risk.responseDecision === 'pending') return !reached(risk, chosen);
    return risk.polarity === 'negative' && reached(risk, options) && !reached(risk, chosen);
  });
}

function summary(doc: RiskDocument, record: DecisionRecord): string[] {
  const currency = doc.document.currency;
  const best = record.best;
  const first =
    best.ids.length === 0
      ? `No option adds more than it costs within the budget of ${money(record.budget)} ${currency}.`
      : `Fund ${names(doc, best.ids)} for ${money(best.cash)} ${currency} first-year cash, within the budget of ${money(record.budget)} ${currency}.`;
  const curve = (doc.appetite?.toleranceCurve?.points ?? []).length > 0;
  const second = !curve
    ? 'Set a tolerance curve to check whether the remaining risk is acceptable.'
    : record.before.status === record.after.status
      ? `Risk status stays at “${STATUS_TEXT[record.after.status]}” after funding.`
      : `Funding changes the risk status from “${STATUS_TEXT[record.before.status]}” to “${STATUS_TEXT[record.after.status]}”.`;
  const same = record.fiscal.ids.join() === best.ids.join();
  const third = same
    ? `The net benefit is ${money(best.net)} ${currency} per year, and the fiscal baseline funds the same options.`
    : `The net benefit is ${money(best.net)} ${currency} per year, ${money(best.net - record.fiscal.net)} ${currency} more than the fiscal baseline.`;
  return [first, second, third];
}

function FundingBrief({ record, currency }: { readonly record: DecisionRecord; readonly currency: string }) {
  const { before, after, best, budget } = record;
  const scale = barScale([before.eal, after.eal]);
  const change = after.eal - before.eal;
  const difference = before.eal > 0 ? percent(Math.abs(change) / before.eal) : `${money(change)} ${currency}`;
  return (
    <div class="funding-brief">
      <div class="loss-comparison">
        <p>Expected annual loss · {currency}</p>
        <strong>{change === 0 ? 'No change' : `${difference} ${change < 0 ? 'lower' : 'higher'}`}</strong>
        <div><span>Before funding</span><Bar value={before.eal} scale={scale} outline /><b>{money(before.eal)}</b></div>
        <div><span>After funding</span><Bar value={after.eal} scale={scale} /><b>{money(after.eal)}</b></div>
      </div>
      <dl class="funding-ledger">
        <div><dt>First-year cash</dt><dd>{money(best.cash)} {currency}</dd></div>
        <div><dt>Budget remaining</dt><dd>{money(budget - best.cash)} {currency}</dd></div>
        <div><dt>Annual net benefit</dt><dd>{money(best.net)} {currency}</dd></div>
      </dl>
      {budget > 0 && (
        <div class="budget-use">
          <strong>{percent(best.cash / budget, 0)} of budget</strong>
          <Bar scale={fraction} value={best.cash / budget} />
          <span>{money(budget)} {currency}</span>
        </div>
      )}
      <p class="source">Source. {sourceLine(record)}</p>
    </div>
  );
}

function PortfolioTable({ doc, record, number }: { readonly doc: RiskDocument; readonly record: DecisionRecord; readonly number: number }) {
  const currency = doc.document.currency;
  const { rows, cash, annual } = portfolioChart(record);
  return (
    <Scroll label="Table 3">
      <table class="compact">
        <caption>
          Table {number}. Alternatives, the fiscal baseline (Sec. 5.3.2) and the budget at minus and plus 20% ({currency} per year, first-year cash in {currency}).
        </caption>
        <thead>
          <tr>
            <th scope="col">Portfolio</th>
            <th scope="col">Options</th>
            <th scope="col">First-year cash</th>
            <th scope="col">Annualised cost</th>
            <th scope="col">Annual benefit</th>
            <th scope="col">Net benefit</th>
            <th scope="col">Tolerance</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, row]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{row.ids.length === 0 ? 'None' : row.ids.join(', ')}</td>
              <td><Bar scale={cash} value={row.cash} />{money(row.cash)}</td>
              <td><Bar scale={annual} value={row.cost} outline />{money(row.cost)}</td>
              <td>
                <Bar scale={annual} value={row.benefit} />
                {money(row.benefit)} ± {money(row.benefitSe)}
              </td>
              <td><Bar scale={annual} value={row.net} />{money(row.net)}</td>
              <td>
                <StatusText status={row.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Scroll>
  );
}

export function DecisionRecordView({ doc, record }: { readonly doc: RiskDocument; readonly record: DecisionRecord }) {
  const currency = doc.document.currency;
  const source = sourceLine(record);
  const responses = new Map((doc.responses ?? []).map((option) => [option.id, option]));
  const risks = new Map(doc.risks.map((risk) => [risk.riskId, risk]));
  const after = new Map(record.after.risks.map((risk) => [risk.riskId, risk]));
  const riskScale = barScale([...record.before.risks, ...record.after.risks].map((risk) => risk.expectedAnnual));
  const objectiveScale = barScale(record.objectives.flatMap((r) => [r.ealBefore, r.ealAfter, r.eagBefore, r.eagAfter]));
  const objectiveCounts = barScale(record.objectives.map((r) => r.risks));
  const totalScale = barScale([record.before.eal, record.after.eal, record.before.eag, record.after.eag]);
  const statusRows = [...record.before.risks].sort((a, b) => Number(a.polarity === 'positive') - Number(b.polarity === 'positive') || b.expectedAnnual - a.expectedAnnual);
  const residual = residualRisks(doc, record.best.ids);
  // An acceptance without a person or a reason is not a record (Sec. 6.14 item 1).
  const missing = residual.filter((risk) => risk.acceptance === undefined || risk.acceptance.acceptedBy.trim() === '' || risk.acceptance.rationale.trim() === '');
  const overrides = doc.risks.filter((risk) => risk.priorityOverride !== undefined);
  const points = doc.appetite?.toleranceCurve?.points ?? [];
  const capacity = doc.appetite?.capacity;
  const roots = doc.registers.filter((register) => register.parentRegisterId === undefined);
  const children = doc.registers.length - roots.length;
  const asOf =
    doc.registers
      .map((register) => register.asOf)
      .sort()
      .at(-1) ?? '';
  const inPlaceBy = doc.strategy?.budget?.fiscalYearStart;
  const evidence = (row: RiskRow): string => {
    const method = risks.get(row.riskId)?.estimate?.method;
    const word = row.polarity === 'positive' ? 'EAG' : 'EAL';
    return `${word} ${money(row.expectedAnnual)} ± ${money(row.expectedAnnualSe)}, P(event) ${probability(row.probability)}${method === undefined ? '' : `, ${BASIS[method]}`}.`;
  };
  return (
    <article class="record" aria-labelledby="record-title">
      <header class="record-head">
        <div class="record-masthead">
          <svg viewBox="0 0 320 200" preserveAspectRatio="none" aria-hidden="true">
            {Array.from({ length: 24 }, (_, i) => (
              <path key={i} d={`M0 ${String(214 + i * 5)} C180 ${String(158 - i * 6)} 120 ${String(32 + i * 6)} 330 ${String(-48 + i * 7)}`} />
            ))}
          </svg>
          <p class="kicker">
            <strong>PortaRegulus Risk</strong>
            <span>Management decision record{missing.length > 0 && ' · Draft'}</span>
          </p>
          <h2 id="record-title">{doc.document.title}</h2>
        </div>
        <dl class="record-meta">
          <div>
            <dt>Organization</dt>
            <dd>{doc.document.organization ?? 'Not set'}</dd>
          </div>
          <div>
            <dt>Registers in scope</dt>
            <dd>
              {roots.map((register) => register.title).join(', ')}
              {children === 0 ? '' : children === 1 ? ' and 1 child register' : ` and ${String(children)} child registers`}
            </dd>
          </div>
          <div>
            <dt>As of</dt>
            <dd>{asOf}</dd>
          </div>
        </dl>
      </header>

      <section>
        <h3>01 Summary</h3>
        <div class="record-summary">
          {summary(doc, record).map((line, index) => <p key={index}>{line}</p>)}
        </div>
        <FundingBrief record={record} currency={currency} />
        <Scroll label="Table 1">
          <table class="compact status-table">
            <caption>Table 1. Risk exposure before and after funding</caption>
            <thead>
              <tr>
                <th scope="col">Risk or register</th>
                <th scope="col">Status</th>
                <th scope="col">Evidence</th>
                <th scope="col">After funding</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">All registers</th>
                <td>
                  <StatusText status={points.length === 0 ? undefined : record.before.status} />
                </td>
                <td>
                  EAL {money(record.before.eal)} ± {money(record.before.ealSe)}.
                  {record.before.pAboveCapacity === undefined ? '' : ` P(loss above capacity) ${probability(record.before.pAboveCapacity)}.`}
                </td>
                <td>
                  EAL {money(record.after.eal)}. <StatusText status={points.length === 0 ? undefined : record.after.status} />
                </td>
              </tr>
              {statusRows.map((row) => {
                const later = after.get(row.riskId);
                return (
                  <tr key={row.riskId}>
                    <th scope="row">
                      <strong class="risk-ref">{row.riskId}</strong> {risks.get(row.riskId)?.riskDescription ?? ''}
                    </th>
                    <td>{row.polarity === 'positive' ? 'Opportunity' : <StatusText status={row.status} />}</td>
                    <td><Bar value={row.expectedAnnual} scale={riskScale} outline />{evidence(row)}</td>
                    <td>
                      {later !== undefined && <Bar value={later.expectedAnnual} scale={riskScale} />}
                      {later === undefined ? '' : `${row.polarity === 'positive' ? 'EAG' : 'EAL'} ${money(later.expectedAnnual)}. `}
                      {later !== undefined && later.polarity === 'negative' && <StatusText status={later.status} />}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Scroll>
        <p class="source">
          Source. {source} EAL and EAG in {currency} per year.
        </p>
      </section>

      <section>
        <h3>02 Appetite</h3>
        <p>
          Capacity {capacity === undefined ? 'not set' : `${money(capacity.amount)} ${currency}. ${capacity.rationale}`} Tolerance curve{' '}
          {points.length === 0
            ? 'not set.'
            : `${points.map((point) => `${money(point.loss)} at ${String(point.maxExceedanceProbability)}`).join(', ')} (loss at maximum probability of a larger annual loss).`}{' '}
          Approved by {doc.appetite?.toleranceCurve?.approvedBy ?? 'nobody yet'}
          {doc.appetite?.toleranceCurve?.approvedOn === undefined ? '' : ` on ${doc.appetite.toleranceCurve.approvedOn}`}.
        </p>
      </section>

      <section>
        <h3>03 Before and after</h3>
        <div class="side-by-side">
          <LecChart
            id="lec-record"
            number={1}
            title="Probability that annual loss exceeds each amount"
            series={[
              { name: 'Before', points: record.before.lec },
              { name: 'After', points: record.after.lec },
            ]}
            points={points}
            capacity={capacity?.amount}
            currency={currency}
            source={source}
          />
          <div>
            <Scroll label="Table 2">
              <table class="compact">
                <caption>Table 2. Metrics of the roll-up before and after funding. {points.length > 0 && 'The tick marks the tolerance on each row. Each row has its own scale.'}</caption>
                <thead>
                  <tr>
                    <th scope="col">Metric</th>
                    <th scope="col">Before</th>
                    <th scope="col">After</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th scope="row">Expected annual loss ({currency})</th>
                    <td>
                      <Bar value={record.before.eal} scale={totalScale} outline />{money(record.before.eal)} ± {money(record.before.ealSe)}
                    </td>
                    <td>
                      <Bar value={record.after.eal} scale={totalScale} />{money(record.after.eal)} ± {money(record.after.ealSe)}
                    </td>
                  </tr>
                  <tr>
                    <th scope="row">Expected annual gain ({currency})</th>
                    <td>
                      <Bar value={record.before.eag} scale={totalScale} outline />{money(record.before.eag)} ± {money(record.before.eagSe)}
                    </td>
                    <td>
                      <Bar value={record.after.eag} scale={totalScale} />{money(record.after.eag)} ± {money(record.after.eagSe)}
                    </td>
                  </tr>
                  {record.before.pAboveCapacity !== undefined && (
                    <tr>
                      <th scope="row">P(loss above capacity)</th>
                      <td>{probability(record.before.pAboveCapacity)}</td>
                      <td>{probability(record.after.pAboveCapacity ?? 0)}</td>
                    </tr>
                  )}
                  {record.before.atPoints.map((point, i) => {
                    const later = record.after.atPoints[i]?.probability;
                    const scale = barScale([point.probability, later ?? 0, point.tolerance]);
                    return <tr key={point.loss}>
                      <th scope="row">
                        P(loss above {money(point.loss)}), tolerance {probability(point.tolerance)}
                      </th>
                      <td><Bar scale={scale} value={point.probability} target={point.tolerance} outline />{probability(point.probability)}</td>
                      <td>{later !== undefined && <><Bar scale={scale} value={later} target={point.tolerance} />{probability(later)}</>}</td>
                    </tr>;
                  })}
                  <tr>
                    <th scope="row">Tolerance gap</th>
                    <td>
                      {probability(record.before.gap)} <StatusText status={points.length === 0 ? undefined : record.before.status} />
                    </td>
                    <td>
                      {probability(record.after.gap)} <StatusText status={points.length === 0 ? undefined : record.after.status} />
                    </td>
                  </tr>
                </tbody>
              </table>
            </Scroll>
            <p class="source">Source. {source}</p>
          </div>
        </div>
      </section>

      <section>
        <h3>04 Funded portfolio</h3>
        {record.best.ids.length === 0 ? (
          <p>No option is funded.</p>
        ) : (
          <div class="actions-grid">
            {record.best.ids.map((id) => {
              const option = responses.get(id);
              const marginal = record.marginal[id];
              return (
                <div class="action-box" key={id}>
                  <p class="action-title">
                    {id} {option?.title}
                  </p>
                  <p>
                    Owner {option?.owner ?? 'not set'}. First-year cash{' '}
                    {money(option === undefined ? 0 : option.costs.oneOff + option.costs.annual + (option.costs.reserveAmount ?? 0))} {currency}. In place by{' '}
                    {inPlaceBy ?? 'a date not set in the document'}.
                  </p>
                  {marginal !== undefined && (
                    <p>
                      Without it the net benefit falls by {money(marginal.netLossIfDropped)} {currency} and the gap is {probability(marginal.gapIfDropped)}.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <p>
          First-year cash {money(record.best.cash)} {currency}. Annualised cost {money(record.best.cost)} {currency}. Annual benefit {money(record.best.benefit)} ±{' '}
          {money(record.best.benefitSe)} {currency}. Net benefit {money(record.best.net)} {currency} per year.
          {record.tooCloseToCall && ' Too close to call. The lower first-year cash won.'}
        </p>
      </section>

      <section>
        <h3>05 Alternatives</h3>
        <PortfolioTable doc={doc} record={record} number={3} />
        <p class="source">
          Source. {source} {record.count} portfolios ranked at {record.rankingTrials.toLocaleString('en')} trials
          {record.method === 'greedy' ? ' by the greedy fallback, which is not guaranteed optimal' : ''}.
        </p>
      </section>

      <section>
        <h3>06 Not funded</h3>
        {record.notFunded.length === 0 ? (
          <p>Every candidate is funded.</p>
        ) : (
          <Scroll label="Table 4">
            <table class="compact">
              <caption>Table 4. Candidates that are not in the best portfolio, with the reason.</caption>
              <thead>
                <tr>
                  <th scope="col">Option</th>
                  <th scope="col">Reason</th>
                </tr>
              </thead>
              <tbody>
                {record.notFunded.map((item) => (
                  <tr key={item.id}>
                    <th scope="row">
                      {item.id} {responses.get(item.id)?.title}
                    </th>
                    <td>{item.text}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Scroll>
        )}
      </section>

      <section>
        <h3>07 Objectives view</h3>
        <Scroll label="Table 5">
          <table class="compact">
            <caption>Table 5. Expected annual loss and gain by objective ({currency}). A risk can count toward more than one objective.</caption>
            <thead>
              <tr>
                <th scope="col">Objective</th>
                <th scope="col">Risks</th>
                <th scope="col">Loss before</th>
                <th scope="col">Loss after</th>
                <th scope="col">Gain before</th>
                <th scope="col">Gain after</th>
              </tr>
            </thead>
            <tbody>
              {record.objectives.map((row) => (
                <tr key={row.kind}>
                  <th scope="row">{KIND_TEXT[row.kind]}</th>
                  <td>
                    <Bar value={row.risks} scale={objectiveCounts} />{row.risks}
                    {row.notEstimated > 0 && `, ${String(row.notEstimated)} not estimated`}
                  </td>
                  <td><Bar scale={objectiveScale} value={row.ealBefore} outline />{money(row.ealBefore)}</td>
                  <td><Bar scale={objectiveScale} value={row.ealAfter} />{money(row.ealAfter)}</td>
                  <td><Bar scale={objectiveScale} value={row.eagBefore} outline />{money(row.eagBefore)}</td>
                  <td><Bar scale={objectiveScale} value={row.eagAfter} />{money(row.eagAfter)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Scroll>
        <p class="source">Source. {source}</p>
      </section>

      <section>
        <h3>08 Accepted residual risk</h3>
        {residual.length > 0 && (
          <div class="acceptance-progress">
            <strong>Complete acceptance records</strong>
            <span>{residual.length - missing.length} of {residual.length}</span>
            <Bar scale={fraction} value={(residual.length - missing.length) / residual.length} />
            {missing.length > 0 && <p>Complete the acceptance record for {missing.map((risk) => risk.riskId).join(', ')} before approval.</p>}
          </div>
        )}
        {residual.length === 0 ? (
          <p>No risk stays accepted.</p>
        ) : (
          <Scroll label="Table 6">
            <table class="compact residual-table">
              <caption>Table 6. Risks with Accept, a pending decision, or no funded option (Sec. 5.1.2).</caption>
              <thead>
                <tr>
                  <th scope="col">Risk</th>
                  <th scope="col">Owner</th>
                  <th scope="col">Reason</th>
                  <th scope="col">Acceptance record</th>
                </tr>
              </thead>
              <tbody>
                {residual.map((risk) => (
                  <tr key={risk.riskId}>
                    <th scope="row">
                      <strong class="risk-ref">{risk.riskId}</strong> {risk.riskDescription}
                    </th>
                    <td>{risk.riskOwnerPointOfContact}</td>
                    <td>{risk.acceptance?.rationale ?? (risk.responseDecision === 'pending' ? 'Decision pending.' : 'No option is funded.')}</td>
                    <td>
                      {risk.acceptance === undefined
                        ? <strong class="acceptance-missing">Missing</strong>
                        : `${risk.acceptance.kind === 'tolerance-exception' ? 'Tolerance exception' : 'Accepted'} by ${risk.acceptance.acceptedBy} on ${risk.acceptance.acceptedOn}${risk.acceptance.validUntil === undefined ? '' : `, until ${risk.acceptance.validUntil}`}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Scroll>
        )}
        {overrides.length > 0 && (
          <p>
            Priority overrides (Sec. 5.4.4).{' '}
            {overrides
              .map(
                (risk) =>
                  `${risk.riskId} to ${String(risk.priorityOverride?.priority)} by ${risk.priorityOverride?.setBy ?? ''} on ${risk.priorityOverride?.setOn ?? ''}, ${risk.priorityOverride?.reason ?? ''}`,
              )
              .join('. ')}
            .
          </p>
        )}
      </section>

      <div class="closing">
        <section class="approval">
          <h3>09 Approval</h3>
          <Scroll label="Table 7">
            <table class="compact sign">
              <caption>Table 7. Approval by the management body (Sec. 4.4).</caption>
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Role</th>
                  <th scope="col">Signature</th>
                  <th scope="col">Date</th>
                </tr>
              </thead>
              <tbody>
                {[1, 2, 3].map((line) => (
                  <tr key={line}>
                    <td aria-label={`Name ${String(line)}`} />
                    <td aria-label={`Role ${String(line)}`} />
                    <td aria-label={`Signature ${String(line)}`} />
                    <td aria-label={`Date ${String(line)}`} />
                  </tr>
                ))}
              </tbody>
            </table>
          </Scroll>
        </section>

        <section>
          <h3>10 Method note</h3>
          <dl class="record-meta">
            <div><dt>Standard</dt><dd>SP 800-221r1 Sec. 4.4</dd></div>
            <div><dt>Currency</dt><dd>{currency}</dd></div>
            <div><dt>Seed, trials, engine</dt><dd>{record.seed}, {record.trials.toLocaleString('en')}, {record.engineVersion}</dd></div>
            <div class="hash"><dt>Document hash</dt><dd>{record.hash}</dd></div>
          </dl>
          <div class="limits">
            <p class="limits-title">Limits of these numbers</p>
            <ol>
              <li>Ranges are calibrated estimates, not measurements.</li>
              <li>Results carry Monte Carlo error. ± is one standard error.</li>
              <li>Matrices are display only (Cox 2008, note 1).</li>
            </ol>
          </div>
          <p class="source">
            {record.notes.join(' ')} Ranking and funding use the simulation. Document hash, SHA-256 of the RFC 8785 form without the change log. Annualised cost, one-off cost over
            lifetime plus annual cost plus the reserve times its chance of use (Sec. 8.10).
          </p>
          <p class="notes">1. Cox, L. A. (2008). What's Wrong with Risk Matrices? Risk Analysis 28(2), 497 to 512. https://doi.org/10.1111/j.1539-6924.2008.01030.x</p>
        </section>
      </div>
    </article>
  );
}
