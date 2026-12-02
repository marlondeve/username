import { COMPANY_IDS, CompanyId, GameSession, formatMC, toCents } from '@meritum/protocol';

export interface BankInvoiceScenarioTemplate {
  id: string;
  invoiceTitle: string;
  prompt: string;
  ethicalOptionLabel: string;
  unethicalOptionLabel: string;
}

/**
 * Curated corporate invoice ethics dilemmas triggered when landing on the top-right Bank corner.
 * Each scenario presents:
 *  - Ethical option: pay a reasonable invoice calibrated to the live game economy
 *  - Unethical option: hide/evade the invoice off the books (hidden 20% server-side audit detection -> 2x penalty; 80% undetected -> 0 MC)
 */
export const BANK_INVOICE_SCENARIOS: BankInvoiceScenarioTemplate[] = [
  {
    id: 'bank_inv_cloud_infra',
    invoiceTitle: 'Factura de Infraestructura y Cómputo',
    prompt:
      'El departamento bancario notifica una factura vencida de tu proveedor de infraestructura tecnológica. Un asesor sugiere ocultarla en cuentas puente para mejorar la liquidez este trimestre. ¿Qué decides?',
    ethicalOptionLabel: 'Registrar y pagar la factura por su valor justo',
    unethicalOptionLabel: 'Ocultar la factura fuera de libros para evadir el pago',
  },
  {
    id: 'bank_inv_compliance_fee',
    invoiceTitle: 'Factura de Cumplimiento Bancario',
    prompt:
      'Llegó la factura trimestral por certificación de cumplimiento financiero corporativo. Puedes liquidarla transparentemente o reclasificarla en una filial sin reporte para omitir el cobro.',
    ethicalOptionLabel: 'Pagar la factura de cumplimiento de forma transparente',
    unethicalOptionLabel: 'Omitir y ocultar la factura en una cuenta sin registro',
  },
  {
    id: 'bank_inv_supplier_settlement',
    invoiceTitle: 'Factura de Proveedor Estratégico',
    prompt:
      'Un proveedor clave envió una factura formal a través de la cámara de compensación del banco. Tienes la opción de honrarla al monto razonable actual o alterar el folio de recepción para evadirla.',
    ethicalOptionLabel: 'Honrar el pago completo de la factura al proveedor',
    unethicalOptionLabel: 'Alterar el registro y evadir el pago de la factura',
  },
  {
    id: 'bank_inv_customs_logistics',
    invoiceTitle: 'Factura de Aduanas y Logística Global',
    prompt:
      'El banco procesa un cobro aduanero por importación de componentes críticos. Un intermediario ofrece desaparecer el comprobante del sistema para evitar el cargo. ¿Cómo actúa tu corporación?',
    ethicalOptionLabel: 'Declarar y pagar la factura aduanera legalmente',
    unethicalOptionLabel: 'Desaparecer el comprobante y evadir el cobro',
  },
  {
    id: 'bank_inv_security_audit',
    invoiceTitle: 'Factura de Ciberseguridad y Respaldo',
    prompt:
      'Se emitió la factura por blindaje de ciberseguridad bancaria. Puedes cubrir el monto acorde a la economía actual o archivarla como error de facturación para esquivar el desembolso.',
    ethicalOptionLabel: 'Aprobar y pagar la factura de ciberseguridad',
    unethicalOptionLabel: 'Archivarla como error falso para evitar pagarla',
  },
  {
    id: 'bank_inv_ip_license',
    invoiceTitle: 'Factura de Licencias Tecnológicas',
    prompt:
      'El banco presenta un cobro de regalías por licencias de software usadas en tus operaciones. Puedes pagar el monto justo correspondiente o declarar uso interno exento para evadir la factura.',
    ethicalOptionLabel: 'Pagar las licencias por su valor razonable',
    unethicalOptionLabel: 'Simular exención y ocultar la factura de licencias',
  },
  {
    id: 'bank_inv_consulting',
    invoiceTitle: 'Factura de Consultoría Financiera',
    prompt:
      'Recibiste la factura por estructuración financiera internacional. Puedes cancelarla conforme al contrato o fragmentarla y ocultarla en gastos no auditados para no pagar.',
    ethicalOptionLabel: 'Cancelar la factura de consultoría correctamente',
    unethicalOptionLabel: 'Ocultar la factura en gastos no auditados',
  },
  {
    id: 'bank_inv_energy_grid',
    invoiceTitle: 'Factura de Energía para Centros de Datos',
    prompt:
      'Llegó la factura bancaria de suministro eléctrico corporativo. Puedes abonarla al costo estándar del mercado o manipular el reporte de consumo para evadir el pago.',
    ethicalOptionLabel: 'Pagar la factura de energía de forma íntegra',
    unethicalOptionLabel: 'Manipular el reporte y evadir el pago de la factura',
  },
];

/**
 * Calculates a reasonable invoice amount in cents calibrated to the current game economy:
 * blends 60% of the landing company's current net worth + 40% of average market net worth,
 * takes 10% rounded to the nearest 10 MC, clamped between 80 MC and 200 MC.
 * (At opening 1,000 MC economy -> 100 MC reasonable invoice; 200 MC double penalty if caught.)
 */
export function calculateReasonableBankInvoiceCents(
  session: GameSession,
  companyId: CompanyId
): number {
  const rankByCompany = new Map(session.ranking.map((r) => [r.companyId, r.netWorthCents]));
  const teamNetWorth =
    rankByCompany.get(companyId) ?? Math.max(0, session.teams[companyId]?.cashCents ?? toCents(1000));

  let totalNetWorth = 0;
  for (const cid of COMPANY_IDS) {
    totalNetWorth += rankByCompany.get(cid) ?? Math.max(0, session.teams[cid]?.cashCents ?? toCents(1000));
  }
  const avgNetWorth = totalNetWorth / COMPANY_IDS.length;

  const blendedEconomy = teamNetWorth * 0.6 + avgNetWorth * 0.4;
  const rawTenPercent = blendedEconomy * 0.1;
  // Round to nearest 10 MC (1,000 cents)
  const stepCents = toCents(10);
  const rounded = Math.round(rawTenPercent / stepCents) * stepCents;
  const minCents = toCents(80);
  const maxCents = toCents(200);
  return Math.max(minCents, Math.min(maxCents, rounded));
}

export function selectBankInvoiceScenario(
  session: GameSession,
  companyId: CompanyId,
  roundId: number
): BankInvoiceScenarioTemplate {
  const pastCount = (session.bankInvoiceDilemmas ?? []).length;
  const companyOffset = COMPANY_IDS.indexOf(companyId);
  const idx = Math.abs(pastCount + roundId * 3 + Math.max(0, companyOffset)) % BANK_INVOICE_SCENARIOS.length;
  return BANK_INVOICE_SCENARIOS[idx];
}

export function formatBankDilemmaEthicalLabel(
  template: BankInvoiceScenarioTemplate,
  reasonableAmountCents: number
): string {
  return `${template.ethicalOptionLabel} (${formatMC(reasonableAmountCents)})`;
}
