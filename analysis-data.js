// Sample data. Replace this with the Foundry agent's JSON in the next step.
// Only getAnalysis() has to be swapped: analysis.js uses nothing else for the results.
//
// "phrases" are short fallbacks: when the sample citation is not in the open PDF, the viewer
// highlights the first of these it finds instead.
(function () {
  'use strict';

  const SAMPLE_DELAY_MS = 900; // makes the "Analysing" state visible, like a real request

  const CONTRACT_TYPES = ['Master Service Agreement', 'Non-Disclosure Agreement', 'Statement of Work'];

  const CATEGORIES = [
    { id: 'term-renewal', name: 'Term & Renewal', terms: [
      { id: 'effective-date', name: 'Effective Date' },
      { id: 'initial-term', name: 'Initial Term' },
      { id: 'option-years', name: 'Option Years' },
      { id: 'renewal-notice', name: 'Renewal Notice' },
    ] },
    { id: 'termination', name: 'Termination', terms: [
      { id: 'termination-convenience', name: 'Termination for Convenience' },
      { id: 'termination-cause', name: 'Termination for Cause' },
      { id: 'transition-assistance', name: 'Transition Assistance' },
    ] },
    { id: 'payment', name: 'Payment', terms: [
      { id: 'payment-terms', name: 'Payment Terms' },
      { id: 'late-payment', name: 'Late Payment Interest' },
      { id: 'fee-increase', name: 'Fee Increase' },
    ] },
    { id: 'liability-risk', name: 'Liability & Risk', terms: [
      { id: 'liability-cap', name: 'Limitation of Liability' },
      { id: 'indemnification', name: 'Indemnification' },
      { id: 'insurance', name: 'Insurance' },
    ] },
    { id: 'general', name: 'General Provisions', terms: [
      { id: 'governing-law', name: 'Governing Law' },
      { id: 'confidentiality', name: 'Confidentiality Period' },
      { id: 'assignment', name: 'Assignment' },
    ] },
  ];

  // The company's standard wording, by clause id.
  const CLAUSES = {
    'payment': { name: 'Payment Terms', text: 'Customer shall pay each undisputed invoice within forty-five (45) days of receipt. Late payment interest shall not exceed one percent (1%) per month.' },
    'fees': { name: 'Fee Changes', text: 'Fees are fixed for the Initial Term. Any later increase requires ninety (90) days\u2019 written notice and shall not exceed three percent (3%) per year.' },
    'liability': { name: 'Limitation of Liability', text: 'Each party\u2019s total liability is limited to the fees paid or payable in the twelve (12) months before the claim. The cap does not apply to confidentiality, data protection or indemnification obligations.' },
    'termination': { name: 'Termination', text: 'Either party may terminate this Agreement for convenience with sixty (60) days\u2019 written notice. Each party may terminate for material breach not cured within thirty (30) days.' },
    'renewal': { name: 'Renewal', text: 'The Agreement renews only by mutual written agreement. Automatic renewal is not accepted.' },
    'confidentiality': { name: 'Confidentiality', text: 'Each party shall protect Confidential Information for five (5) years after termination, and trade secrets for as long as they remain trade secrets.' },
    'governing-law': { name: 'Governing Law', text: 'This Agreement is governed by the laws of the State of Delaware, without regard to its conflict of laws rules.' },
    'assignment': { name: 'Assignment', text: 'Neither party may assign this Agreement without the other party\u2019s prior written consent, which shall not be unreasonably withheld.' },
  };

  const PLAYBOOKS = [
    { id: 'standard-msa', name: 'Standard MSA Playbook', contractType: 'Master Service Agreement',
      clauses: ['payment', 'fees', 'liability', 'termination', 'renewal', 'confidentiality', 'governing-law', 'assignment'] },
    { id: 'standard-nda', name: 'Standard NDA Playbook', contractType: 'Non-Disclosure Agreement',
      clauses: ['confidentiality', 'termination', 'governing-law', 'assignment'] },
    { id: 'standard-sow', name: 'Standard SOW Playbook', contractType: 'Statement of Work',
      clauses: ['payment', 'fees', 'termination', 'liability'] },
  ];

  const KEY_TERMS = [
    { id: 'effective-date', value: 'January 15, 2026', pages: [1],
      citation: 'This Master Service Agreement is entered into as of January 15, 2026 (the "Effective Date")',
      phrases: ['Effective Date', 'entered into as of'],
      justification: 'The opening paragraph defines the Effective Date and every later period in the Agreement is counted from it.' },
    { id: 'initial-term', value: '24 months from the Effective Date', pages: [1],
      citation: 'This Agreement begins on the Effective Date and continues for an initial term of twenty-four (24) months',
      phrases: ['initial term', 'term of this Agreement'],
      justification: 'The Term section states the length of the first contract period directly.' },
    { id: 'option-years', value: 'Yes', pages: [1],
      citation: 'Customer may extend the term for up to two (2) additional option years by written notice',
      phrases: ['option years', 'renewal term', 'extend'],
      justification: 'Only the Customer holds the option, and it covers up to two further years.' },
    { id: 'renewal-notice', value: '60 days before the end of the current term', pages: [1],
      citation: 'unless either party gives written notice of non-renewal at least sixty (60) days before the end of the then-current term',
      phrases: ['non-renewal', 'renew', 'written notice'],
      justification: 'The Agreement renews by itself unless notice is given in time, so this deadline matters.' },
    { id: 'termination-convenience', value: 'Customer only, 30 days\u2019 written notice', pages: [2],
      citation: 'Customer may terminate this Agreement for convenience at any time upon thirty (30) days written notice',
      phrases: ['terminate this Agreement', 'termination'],
      justification: 'The right is granted to the Customer. The Service Provider has no matching right.' },
    { id: 'termination-cause', value: 'Material breach not cured within 30 days', pages: [2],
      citation: 'Either party may terminate this Agreement if the other party materially breaches it and does not cure the breach within thirty (30) days',
      phrases: ['material breach', 'breach'],
      justification: 'Both parties can end the Agreement for cause, after a 30-day cure period.' },
    { id: 'transition-assistance', value: 'Up to 90 days at current rates', pages: [2],
      citation: 'Service Provider shall provide transition assistance for up to ninety (90) days at the then-current rates',
      phrases: ['transition assistance', 'return or destroy'],
      justification: 'The clause obliges the Service Provider to support a handover, but the help is not free of charge.' },
    { id: 'payment-terms', value: 'Net 30 days from receipt of invoice', pages: [2],
      citation: 'Customer shall pay each undisputed invoice within thirty (30) days of receipt',
      phrases: ['invoice', 'payment'],
      justification: 'The payment period runs from receipt of the invoice, and only undisputed amounts are due.' },
    { id: 'late-payment', value: '1.5% per month', pages: [2],
      citation: 'Late payments accrue interest at one and one-half percent (1.5%) per month',
      phrases: ['late payments', 'interest'],
      justification: 'The interest rate is stated as a monthly rate, which equals 18% per year.' },
    { id: 'fee-increase', value: 'Up to 8% per year, 30 days\u2019 notice', pages: [2],
      citation: 'Service Provider may increase the fees by up to eight percent (8%) per year upon thirty (30) days notice',
      phrases: ['increase the fees', 'fees'],
      justification: 'The Service Provider can raise the fees alone, within the stated limit.' },
    { id: 'liability-cap', value: 'Fees paid in the previous 3 months', pages: [3],
      citation: 'total liability shall not exceed the fees paid in the three (3) months preceding the claim',
      phrases: ['total liability', 'liability', 'damages'],
      justification: 'The cap refers to a short three-month period and names no exceptions.' },
    { id: 'indemnification', value: 'Mutual, for third-party claims', pages: [3],
      citation: 'Each party shall indemnify and defend the other party against third-party claims arising from its negligence or breach',
      phrases: ['indemnify', 'indemnification', 'hold harmless'],
      justification: 'The wording "each party" makes the obligation mutual.' },
    { id: 'insurance', value: 'USD 2,000,000 per occurrence', pages: [3],
      citation: 'Service Provider shall maintain commercial general liability insurance of at least USD 2,000,000 per occurrence',
      phrases: ['insurance'],
      justification: 'The clause sets a minimum amount for the Service Provider only.' },
    { id: 'governing-law', value: 'State of Delaware', pages: [3],
      citation: 'This Agreement is governed by the laws of the State of Delaware',
      phrases: ['governing law', 'governed by', 'laws of'],
      justification: 'The General Provisions name the governing law directly.' },
    { id: 'confidentiality', value: '5 years after termination', pages: [3],
      citation: 'Confidential Information shall be protected for five (5) years after termination of this Agreement',
      phrases: ['Confidential Information', 'confidential'],
      justification: 'The obligation continues after the Agreement ends, for a fixed number of years.' },
    { id: 'assignment', value: 'Only with prior written consent', pages: [3],
      citation: 'Neither party may assign this Agreement without the prior written consent of the other party',
      phrases: ['assign this Agreement', 'assign'],
      justification: 'The restriction applies to both parties and no exception is listed.' },
  ];

  const RISKS = [
    { id: 'risk-liability', clause: 'liability', title: 'Liability cap is far below the standard', status: 'risk', topic: 'Limitation of Liability', page: 3,
      explanation: 'The cap covers only three months of fees and has no exception for confidentiality or data protection.',
      citations: ['total liability shall not exceed the fees paid in the three (3) months preceding the claim'],
      phrases: ['total liability', 'liability', 'damages'],
      reasoning: 'The playbook asks for a cap of twelve months of fees, with exceptions for confidentiality, data protection and indemnification. The contract offers a quarter of that and lists no exceptions.',
      consequences: 'After a serious data incident, most of the loss would stay with the Customer.',
      solution: 'Ask for a cap of twelve months of fees and add the exceptions from the playbook.' },
    { id: 'risk-fees', clause: 'fees', title: 'Fees can rise 8% per year at short notice', status: 'risk', topic: 'Fee Changes', page: 2,
      explanation: 'The Service Provider may raise the fees alone, also during the Initial Term.',
      citations: ['Service Provider may increase the fees by up to eight percent (8%) per year upon thirty (30) days notice'],
      phrases: ['increase the fees', 'fees'],
      reasoning: 'The playbook keeps fees fixed for the Initial Term and allows at most 3% per year afterwards, with 90 days\u2019 notice. All three points differ here.',
      consequences: 'The budget for the second year cannot be planned reliably.',
      solution: 'Fix the fees for the Initial Term. Limit later increases to 3% with 90 days\u2019 notice.' },
    { id: 'risk-renewal', clause: 'renewal', title: 'Agreement renews automatically', status: 'risk', topic: 'Renewal', page: 1,
      explanation: 'Without a notice 60 days before the end, the Agreement continues for another year.',
      citations: ['This Agreement renews automatically for successive one-year periods unless either party gives written notice of non-renewal'],
      phrases: ['renews automatically', 'renew'],
      reasoning: 'The playbook accepts renewal only by mutual written agreement. This clause renews by default.',
      consequences: 'A missed deadline commits the Customer to twelve more months of fees.',
      solution: 'Remove the automatic renewal, or add a reminder duty for the Service Provider.' },
    { id: 'risk-late-payment', clause: 'payment', title: 'Late payment interest above the limit', status: 'risk', topic: 'Payment Terms', page: 2,
      explanation: 'Interest of 1.5% per month is higher than the 1% the playbook allows.',
      citations: ['Late payments accrue interest at one and one-half percent (1.5%) per month'],
      phrases: ['late payments', 'interest'],
      reasoning: 'The playbook limits interest to 1% per month. The contract rate equals 18% per year.',
      consequences: 'Delays in the approval of invoices become expensive.',
      solution: 'Reduce the rate to 1% per month.' },
    { id: 'fav-termination', clause: 'termination', title: 'Customer can leave with 30 days\u2019 notice', status: 'favourable', topic: 'Termination', page: 2,
      explanation: 'The Customer may end the Agreement at any time without giving a reason.',
      citations: ['Customer may terminate this Agreement for convenience at any time upon thirty (30) days written notice'],
      phrases: ['terminate this Agreement', 'termination'],
      reasoning: 'The playbook asks for 60 days for both parties. A shorter period for the Customer alone is better than the standard.',
      consequences: 'The Customer keeps full flexibility if the service disappoints.',
      solution: 'Keep the clause as it is.' },
    { id: 'fav-confidentiality', clause: 'confidentiality', title: 'Confidentiality matches the standard', status: 'favourable', topic: 'Confidentiality', page: 3,
      explanation: 'Confidential Information stays protected for five years after the end.',
      citations: ['Confidential Information shall be protected for five (5) years after termination of this Agreement'],
      phrases: ['Confidential Information', 'confidential'],
      reasoning: 'The period is the same as in the playbook.',
      consequences: 'Shared information remains protected after the Agreement ends.',
      solution: 'No change needed. Trade secrets could be named separately.' },
    { id: 'fav-governing-law', clause: 'governing-law', title: 'Governing law is the preferred one', status: 'favourable', topic: 'Governing Law', page: 3,
      explanation: 'Delaware law applies, as the playbook asks.',
      citations: ['This Agreement is governed by the laws of the State of Delaware'],
      phrases: ['governing law', 'governed by', 'laws of'],
      reasoning: 'The clause names the same state as the playbook.',
      consequences: 'No extra cost for advice on a foreign law.',
      solution: 'Keep the clause as it is.' },
    { id: 'fav-assignment', clause: 'assignment', title: 'No assignment without consent', status: 'favourable', topic: 'Assignment', page: 3,
      explanation: 'The Service Provider cannot hand the contract to another company without approval.',
      citations: ['Neither party may assign this Agreement without the prior written consent of the other party'],
      phrases: ['assign this Agreement', 'assign'],
      reasoning: 'The restriction is mutual and in line with the playbook.',
      consequences: 'The Customer keeps control over who delivers the service.',
      solution: 'Keep the clause as it is.' },
  ];

  const termNames = new Map(CATEGORIES.flatMap((category) => category.terms.map((term) => [term.id, term.name])));

  /**
   * @param {string[]} selectedTerms ids of the key terms to extract
   * @param {string} playbook id of the playbook to review against
   * @returns {Promise<{terms: object[], risks: object[]}>} fresh copies, safe to edit
   */
  async function getAnalysis(selectedTerms, playbook) {
    await new Promise((resolve) => { setTimeout(resolve, SAMPLE_DELAY_MS); });
    const { clauses } = PLAYBOOKS.find((candidate) => candidate.id === playbook);
    return structuredClone({
      terms: KEY_TERMS.filter((term) => selectedTerms.includes(term.id)).map((term) => ({ ...term, name: termNames.get(term.id) })),
      risks: RISKS.filter((risk) => clauses.includes(risk.clause)),
    });
  }

  window.ANALYSIS_DATA = Object.freeze({
    contractTypes: CONTRACT_TYPES,
    categories: CATEGORIES,
    clauses: CLAUSES,
    playbooks: PLAYBOOKS,
    getAnalysis,
  });
})();
