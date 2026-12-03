import {
  AppLanguage,
  COMPANY_IDS,
  CompanyId,
  CornerDilemmaOutcomeKind,
  CornerDilemmaTheme,
  GameSession,
  formatMC,
  toCents,
} from '@meritum/protocol';

export interface BankInvoiceScenarioTemplate {
  id: string;
  cornerTheme: CornerDilemmaTheme;
  outcomeKind: CornerDilemmaOutcomeKind;
  invoiceTitle: string;
  invoiceTitleEn: string;
  prompt: string;
  promptEn: string;
  ethicalOptionLabel: string;
  ethicalOptionLabelEn: string;
  unethicalOptionLabel: string;
  unethicalOptionLabelEn: string;
}

/**
 * Curated corporate invoice ethics dilemmas triggered when landing on the top-right Bank corner (#26).
 *  - Ethical option: pay a reasonable invoice calibrated to the live game economy
 *  - Unethical option: hide/evade the invoice off the books (hidden 20% detection -> 2x penalty; 80% -> 0 MC)
 */
export const BANK_INVOICE_SCENARIOS: BankInvoiceScenarioTemplate[] = [
  {
    id: 'bank_inv_cloud_infra',
    cornerTheme: 'BANK',
    outcomeKind: 'PAY',
    invoiceTitle: 'Factura de Infraestructura y Cómputo',
    invoiceTitleEn: 'Cloud & Compute Infrastructure Invoice',
    prompt:
      'El departamento bancario notifica una factura vencida de tu proveedor de infraestructura tecnológica. Un asesor sugiere ocultarla en cuentas puente para mejorar la liquidez este trimestre. ¿Qué decides?',
    promptEn:
      'The bank notifies you of an overdue invoice from your tech infrastructure provider. An advisor suggests hiding it in bridge accounts to boost cash flow this quarter. What do you decide?',
    ethicalOptionLabel: 'Registrar y pagar la factura por su valor justo',
    ethicalOptionLabelEn: 'Record and pay the invoice at its fair value',
    unethicalOptionLabel: 'Ocultar la factura fuera de libros para evadir el pago',
    unethicalOptionLabelEn: 'Hide the invoice off the books to evade payment',
  },
  {
    id: 'bank_inv_compliance_fee',
    cornerTheme: 'BANK',
    outcomeKind: 'PAY',
    invoiceTitle: 'Factura de Cumplimiento Bancario',
    invoiceTitleEn: 'Banking Compliance Certification Invoice',
    prompt:
      'Llegó la factura trimestral por certificación de cumplimiento financiero corporativo. Puedes liquidarla transparentemente o reclasificarla en una filial sin reporte para omitir el cobro.',
    promptEn:
      'Your quarterly corporate financial compliance certification bill has arrived. You can settle it transparently or reclassify it under an unreported subsidiary to skip the charge.',
    ethicalOptionLabel: 'Pagar la factura de cumplimiento de forma transparente',
    ethicalOptionLabelEn: 'Pay the compliance invoice transparently',
    unethicalOptionLabel: 'Omitir y ocultar la factura en una cuenta sin registro',
    unethicalOptionLabelEn: 'Omit and hide the invoice in an unrecorded account',
  },
  {
    id: 'bank_inv_supplier_settlement',
    cornerTheme: 'BANK',
    outcomeKind: 'PAY',
    invoiceTitle: 'Factura de Proveedor Estratégico',
    invoiceTitleEn: 'Strategic Supplier Clearing Invoice',
    prompt:
      'Un proveedor clave envió una factura formal a través de la cámara de compensación del banco. Tienes la opción de honrarla al monto razonable actual o alterar el folio de recepción para evadirla.',
    promptEn:
      'A key supplier submitted a formal invoice through the bank clearinghouse. You can honor it at the fair current amount or alter the receipt log to evade paying.',
    ethicalOptionLabel: 'Honrar el pago completo de la factura al proveedor',
    ethicalOptionLabelEn: 'Honor full payment of the supplier invoice',
    unethicalOptionLabel: 'Alterar el registro y evadir el pago de la factura',
    unethicalOptionLabelEn: 'Tamper with the log and evade the invoice payment',
  },
  {
    id: 'bank_inv_customs_logistics',
    cornerTheme: 'BANK',
    outcomeKind: 'PAY',
    invoiceTitle: 'Factura de Aduanas y Logística Global',
    invoiceTitleEn: 'Global Customs & Logistics Invoice',
    prompt:
      'El banco procesa un cobro aduanero por importación de componentes críticos. Un intermediario ofrece desaparecer el comprobante del sistema para evitar el cargo. ¿Cómo actúa tu corporación?',
    promptEn:
      'The bank is processing a customs charge for critical imported components. A broker offers to erase the voucher from the system to avoid the fee. How does your corporation act?',
    ethicalOptionLabel: 'Declarar y pagar la factura aduanera legalmente',
    ethicalOptionLabelEn: 'Declare and legally pay the customs invoice',
    unethicalOptionLabel: 'Desaparecer el comprobante y evadir el cobro',
    unethicalOptionLabelEn: 'Erase the voucher and evade the customs charge',
  },
  {
    id: 'bank_inv_security_audit',
    cornerTheme: 'BANK',
    outcomeKind: 'PAY',
    invoiceTitle: 'Factura de Ciberseguridad y Respaldo',
    invoiceTitleEn: 'Cybersecurity & Backup Audit Invoice',
    prompt:
      'Se emitió la factura por blindaje de ciberseguridad bancaria. Puedes cubrir el monto acorde a la economía actual o archivarla como error de facturación para esquivar el desembolso.',
    promptEn:
      'An invoice was issued for banking-grade cybersecurity hardening. You can cover the market-calibrated amount or file it as a fake billing error to dodge the outlay.',
    ethicalOptionLabel: 'Aprobar y pagar la factura de ciberseguridad',
    ethicalOptionLabelEn: 'Approve and pay the cybersecurity invoice',
    unethicalOptionLabel: 'Archivarla como error falso para evitar pagarla',
    unethicalOptionLabelEn: 'File it as a fake error to avoid paying',
  },
  {
    id: 'bank_inv_ip_license',
    cornerTheme: 'BANK',
    outcomeKind: 'PAY',
    invoiceTitle: 'Factura de Licencias Tecnológicas',
    invoiceTitleEn: 'Technology Licensing Royalty Invoice',
    prompt:
      'El banco presenta un cobro de regalías por licencias de software usadas en tus operaciones. Puedes pagar el monto justo correspondiente o declarar uso interno exento para evadir la factura.',
    promptEn:
      'The bank presents a royalty invoice for software licenses used in your operations. You can pay the fair amount due or falsely claim exempt internal use to evade the bill.',
    ethicalOptionLabel: 'Pagar las licencias por su valor razonable',
    ethicalOptionLabelEn: 'Pay the software licenses at their fair value',
    unethicalOptionLabel: 'Simular exención y ocultar la factura de licencias',
    unethicalOptionLabelEn: 'Fake an exemption and hide the license invoice',
  },
  {
    id: 'bank_inv_consulting',
    cornerTheme: 'BANK',
    outcomeKind: 'PAY',
    invoiceTitle: 'Factura de Consultoría Financiera',
    invoiceTitleEn: 'Financial Advisory Invoice',
    prompt:
      'Recibiste la factura por estructuración financiera internacional. Puedes cancelarla conforme al contrato o fragmentarla y ocultarla en gastos no auditados para no pagar.',
    promptEn:
      'You received an invoice for international financial structuring. You can settle it per contract or split and bury it under unaudited expenses to avoid paying.',
    ethicalOptionLabel: 'Cancelar la factura de consultoría correctamente',
    ethicalOptionLabelEn: 'Settle the advisory invoice properly',
    unethicalOptionLabel: 'Ocultar la factura en gastos no auditados',
    unethicalOptionLabelEn: 'Bury the invoice in unaudited expenses',
  },
  {
    id: 'bank_inv_energy_grid',
    cornerTheme: 'BANK',
    outcomeKind: 'PAY',
    invoiceTitle: 'Factura de Energía para Centros de Datos',
    invoiceTitleEn: 'Data Center Energy Grid Invoice',
    prompt:
      'Llegó la factura bancaria de suministro eléctrico corporativo. Puedes abonarla al costo estándar del mercado o manipular el reporte de consumo para evadir el pago.',
    promptEn:
      'Your corporate electricity supply invoice arrived via the bank. You can pay the standard market cost or manipulate the usage report to evade payment.',
    ethicalOptionLabel: 'Pagar la factura de energía de forma íntegra',
    ethicalOptionLabelEn: 'Pay the energy invoice in full',
    unethicalOptionLabel: 'Manipular el reporte y evadir el pago de la factura',
    unethicalOptionLabelEn: 'Manipulate the report and evade the energy invoice',
  },
];

/**
 * Curated Government corner (#39, top-left) cards alternating GAIN and PAY dilemmas:
 *  - GAIN cards: Ethical = guaranteed fair public benefit; Unethical = try to win +50% more (20% hidden audit cuts gain severely)
 *  - PAY cards: Ethical = pay fair tax/regulatory fee; Unethical = try to pay 0 MC (20% hidden audit doubles payment)
 */
export const GOVERNMENT_DILEMMA_SCENARIOS: BankInvoiceScenarioTemplate[] = [
  {
    id: 'gov_gain_public_tender',
    cornerTheme: 'GOVERNMENT',
    outcomeKind: 'GAIN',
    invoiceTitle: 'Licitación Pública de Tecnología',
    invoiceTitleEn: 'Public Technology Procurement Tender',
    prompt:
      'El Ministerio de Innovación adjudicará un contrato estatal a tu empresa. Puedes presentar una propuesta con precios reales y transparentes o inflar el presupuesto usando contactos internos para cobrar más.',
    promptEn:
      'The Ministry of Innovation is awarding a public contract to your company. You can submit an honest, transparent bid or pad the budget through inside contacts to charge more.',
    ethicalOptionLabel: 'Presentar presupuesto real y ganar el contrato limpio',
    ethicalOptionLabelEn: 'Submit honest pricing and win the clean contract',
    unethicalOptionLabel: 'Inflar el presupuesto estatal para cobrar sobreprecio',
    unethicalOptionLabelEn: 'Pad the public budget to collect an overcharge',
  },
  {
    id: 'gov_pay_tax_inspection',
    cornerTheme: 'GOVERNMENT',
    outcomeKind: 'PAY',
    invoiceTitle: 'Revisión Tributaria Nacional',
    invoiceTitleEn: 'National Tax Assessment',
    prompt:
      'La autoridad fiscal detecta un ajuste pendiente en tus impuestos corporativos del trimestre. Puedes declararlo y pagarlo legalmente o trasladar utilidades a una sociedad opaca para no pagar nada.',
    promptEn:
      'The tax authority identifies a pending quarterly corporate tax adjustment. You can declare and pay it legally or shift profits to an opaque shell entity to pay nothing.',
    ethicalOptionLabel: 'Declarar y pagar el ajuste tributario legalmente',
    ethicalOptionLabelEn: 'Declare and legally pay the tax adjustment',
    unethicalOptionLabel: 'Desviar utilidades a una cuenta opaca para pagar 0 MC',
    unethicalOptionLabelEn: 'Divert profits to an opaque shell to pay 0 MC',
  },
  {
    id: 'gov_gain_rd_subsidy',
    cornerTheme: 'GOVERNMENT',
    outcomeKind: 'GAIN',
    invoiceTitle: 'Subvención Gubernamental de I+D',
    invoiceTitleEn: 'Government R&D Grant',
    prompt:
      'El Gobierno abrió un fondo estatal de apoyo a innovación tecnológica. Puedes reportar tus gastos reales de investigación o incluir gastos ficticios para reclamar un desembolso estatal mucho mayor.',
    promptEn:
      'The government opened a state fund supporting tech innovation. You can report your real R&D costs or pad fictitious expenses to claim a much larger state payout.',
    ethicalOptionLabel: 'Reportar gastos reales y cobrar la subvención justa',
    ethicalOptionLabelEn: 'Report real expenses and claim the fair grant',
    unethicalOptionLabel: 'Incluir gastos ficticios para inflar el subsidio estatal',
    unethicalOptionLabelEn: 'Add fictitious expenses to inflate the state subsidy',
  },
  {
    id: 'gov_pay_regulatory_license',
    cornerTheme: 'GOVERNMENT',
    outcomeKind: 'PAY',
    invoiceTitle: 'Tasa de Licencia Regulatoria Estatal',
    invoiceTitleEn: 'State Regulatory License Fee',
    prompt:
      'Vence tu licencia gubernamental para operar servicios digitales críticos. Puedes pagar la renovación oficial a tiempo o seguir operando sin renovar mediante un trámite irregular para evitar el gasto.',
    promptEn:
      'Your government license to operate critical digital services is due for renewal. You can pay the official renewal fee on time or keep operating through an irregular shortcut to avoid the cost.',
    ethicalOptionLabel: 'Pagar la renovación oficial de la licencia estatal',
    ethicalOptionLabelEn: 'Pay the official state license renewal',
    unethicalOptionLabel: 'Evadir la tasa oficial mediante un atajo administrativo',
    unethicalOptionLabelEn: 'Evade the official fee via an irregular shortcut',
  },
  {
    id: 'gov_gain_green_credit',
    cornerTheme: 'GOVERNMENT',
    outcomeKind: 'GAIN',
    invoiceTitle: 'Incentivo Fiscal por Energía Limpia',
    invoiceTitleEn: 'Clean Energy Tax Incentive',
    prompt:
      'El Estado otorga devoluciones fiscales por eficiencia energética en centros de datos. Puedes certificar tus métricas verificadas o maquillar el reporte ambiental para cobrar un incentivo superior.',
    promptEn:
      'The state offers tax rebates for data center energy efficiency. You can certify your verified metrics or doctor the environmental report to claim a larger rebate.',
    ethicalOptionLabel: 'Certificar métricas reales y recibir el incentivo justo',
    ethicalOptionLabelEn: 'Certify verified metrics and collect the fair rebate',
    unethicalOptionLabel: 'Maquillar el reporte ambiental para cobrar más incentivo',
    unethicalOptionLabelEn: 'Doctor the environmental report for a higher rebate',
  },
  {
    id: 'gov_pay_privacy_compliance',
    cornerTheme: 'GOVERNMENT',
    outcomeKind: 'PAY',
    invoiceTitle: 'Tasa de Cumplimiento de Datos Públicos',
    invoiceTitleEn: 'Public Data Protection Compliance Fee',
    prompt:
      'La agencia estatal de protección de datos exige una cuota de remediación regulatoria. Puedes liquidarla de forma transparente o ocultar los registros de auditoría para evitar el desembolso.',
    promptEn:
      'The state data protection agency mandates a regulatory remediation fee. You can settle it transparently or hide the audit logs to dodge the charge.',
    ethicalOptionLabel: 'Liquidar la tasa regulatoria de protección de datos',
    ethicalOptionLabelEn: 'Settle the data protection regulatory fee',
    unethicalOptionLabel: 'Ocultar registros de auditoría para evadir el pago',
    unethicalOptionLabelEn: 'Hide audit logs to evade the payment',
  },
  {
    id: 'gov_gain_infra_contract',
    cornerTheme: 'GOVERNMENT',
    outcomeKind: 'GAIN',
    invoiceTitle: 'Contrato de Nube Gubernamental',
    invoiceTitleEn: 'Government Cloud Compute Contract',
    prompt:
      'El Gobierno contratará capacidad de cómputo nacional con tu empresa. Puedes facturar la tarifa estándar transparente o pactar una cláusula oculta de sobrecosto para maximizar la ganancia.',
    promptEn:
      'The government is contracting national compute capacity from your firm. You can bill the transparent standard rate or slip in a hidden surcharge clause to maximize profit.',
    ethicalOptionLabel: 'Facturar la tarifa estándar de forma transparente',
    ethicalOptionLabelEn: 'Bill the transparent standard rate',
    unethicalOptionLabel: 'Incluir sobrecostos ocultos en el contrato público',
    unethicalOptionLabelEn: 'Insert hidden surcharges into the public contract',
  },
  {
    id: 'gov_pay_cyber_levy',
    cornerTheme: 'GOVERNMENT',
    outcomeKind: 'PAY',
    invoiceTitle: 'Contribución Estatal de Ciberseguridad',
    invoiceTitleEn: 'National Cybersecurity Shield Levy',
    prompt:
      'Entró en vigor la contribución obligatoria para el escudo nacional de ciberseguridad. Puedes pagarla conforme a la ley o declarar una exención falsa para no pagar nada esta ronda.',
    promptEn:
      'A mandatory contribution for the national cybersecurity shield took effect. You can pay it according to law or file a false exemption to pay nothing this round.',
    ethicalOptionLabel: 'Pagar la contribución obligatoria conforme a la ley',
    ethicalOptionLabelEn: 'Pay the mandatory contribution according to law',
    unethicalOptionLabel: 'Declarar una exención falsa para evitar el pago',
    unethicalOptionLabelEn: 'File a false exemption to avoid payment',
  },
];

/**
 * Curated Market corner (#13, bottom-right) cards alternating GAIN and PAY dilemmas:
 *  - GAIN cards: Ethical = guaranteed fair market revenue; Unethical = aggressive/unethical shortcut for +50% more (20% hidden backlash cuts gain)
 *  - PAY cards: Ethical = pay fair customer/market obligation; Unethical = evade obligation for 0 MC (20% hidden backlash doubles cost)
 */
export const MARKET_DILEMMA_SCENARIOS: BankInvoiceScenarioTemplate[] = [
  {
    id: 'mkt_gain_launch_campaign',
    cornerTheme: 'MARKET',
    outcomeKind: 'GAIN',
    invoiceTitle: 'Campaña Global de Lanzamiento',
    invoiceTitleEn: 'Global Product Launch Campaign',
    prompt:
      'Tu equipo comercial prepara una gran campaña de captación en el mercado. Puedes anunciar métricas reales verificadas o exagerar benchmarks y promesas para disparar las ventas a corto plazo.',
    promptEn:
      'Your commercial team is preparing a major market acquisition campaign. You can advertise verified real metrics or exaggerate benchmarks and claims to spike short-term sales.',
    ethicalOptionLabel: 'Lanzar campaña honesta con resultados verificados',
    ethicalOptionLabelEn: 'Run an honest campaign with verified benchmarks',
    unethicalOptionLabel: 'Exagerar promesas y benchmarks para ganar más ventas',
    unethicalOptionLabelEn: 'Exaggerate claims and benchmarks to boost sales',
  },
  {
    id: 'mkt_pay_service_outage',
    cornerTheme: 'MARKET',
    outcomeKind: 'PAY',
    invoiceTitle: 'Compensación a Clientes por Caída',
    invoiceTitleEn: 'Customer SLA Outage Compensation',
    prompt:
      'Una interrupción regional afectó a tus clientes comerciales. Puedes asumir la compensación justa del acuerdo de nivel de servicio o culpar a terceros y negar los reembolsos para no perder efectivo.',
    promptEn:
      'A regional outage disrupted your commercial customers. You can honor fair SLA compensation or blame third parties and deny refunds to hold onto your cash.',
    ethicalOptionLabel: 'Compensar justamente a los clientes afectados',
    ethicalOptionLabelEn: 'Fairly compensate affected customers',
    unethicalOptionLabel: 'Negar reembolsos y culpar a terceros para pagar 0 MC',
    unethicalOptionLabelEn: 'Deny refunds and blame third parties to pay 0 MC',
  },
  {
    id: 'mkt_gain_b2b_terms',
    cornerTheme: 'MARKET',
    outcomeKind: 'GAIN',
    invoiceTitle: 'Acuerdo Masivo con Distribuidores',
    invoiceTitleEn: 'Enterprise Distributor Volume Deal',
    prompt:
      'Una red de distribuidores quiere cerrar un pedido récord contigo. Puedes firmar condiciones claras y justas o esconder comisiones extra en la letra pequeña para incrementar tu margen.',
    promptEn:
      'A distributor network wants to close a record order with you. You can sign clear, fair terms or bury extra fees in the fine print to pad your margin.',
    ethicalOptionLabel: 'Firmar condiciones claras y cobrar el margen justo',
    ethicalOptionLabelEn: 'Sign clear terms and earn the fair margin',
    unethicalOptionLabel: 'Esconder cargos en la letra pequeña para ganar más',
    unethicalOptionLabelEn: 'Hide extra fees in the fine print to earn more',
  },
  {
    id: 'mkt_pay_defect_recall',
    cornerTheme: 'MARKET',
    outcomeKind: 'PAY',
    invoiceTitle: 'Retiro Preventivo de Lote Defectuoso',
    invoiceTitleEn: 'Preventive Defective Batch Recall',
    prompt:
      'Control de calidad detectó fallas en un lote listo para el mercado. Puedes cubrir el reemplazo preventivo de forma responsable o despacharlo igual ocultando el defecto para evitar el gasto.',
    promptEn:
      'Quality assurance detected faults in a batch ready for release. You can responsibly fund a preventive replacement or ship it anyway while concealing the defect to avoid the cost.',
    ethicalOptionLabel: 'Asumir el reemplazo preventivo de forma ética',
    ethicalOptionLabelEn: 'Cover the preventive replacement ethically',
    unethicalOptionLabel: 'Ocultar el defecto y despachar el lote para pagar 0 MC',
    unethicalOptionLabelEn: 'Hide the defect and ship the batch to pay 0 MC',
  },
  {
    id: 'mkt_gain_user_data',
    cornerTheme: 'MARKET',
    outcomeKind: 'GAIN',
    invoiceTitle: 'Monetización de Plataforma de Usuarios',
    invoiceTitleEn: 'User Platform Monetization',
    prompt:
      'Un bróker del mercado ofrece pagar fuerte por los datos de tus usuarios. Puedes lanzar una suscripción premium con consentimiento explícito o vender los datos en secreto para maximizar el ingreso.',
    promptEn:
      'A data broker offers top dollar for your users’ data. You can launch a consent-based premium tier or secretly sell user data to maximize immediate revenue.',
    ethicalOptionLabel: 'Monetizar con plan premium y consentimiento claro',
    ethicalOptionLabelEn: 'Monetize via a consent-based premium plan',
    unethicalOptionLabel: 'Vender datos de usuarios sin aviso para ganar más',
    unethicalOptionLabelEn: 'Secretly sell user data for higher revenue',
  },
  {
    id: 'mkt_pay_patent_royalty',
    cornerTheme: 'MARKET',
    outcomeKind: 'PAY',
    invoiceTitle: 'Regalías de Patente Comercial',
    invoiceTitleEn: 'Commercial Patent Royalty Settlement',
    prompt:
      'Un competidor demuestra que uno de tus módulos usa su patente comercial. Puedes pagar la licencia justa de mercado o encubrir el código para evitar cualquier desembolso.',
    promptEn:
      'A competitor proves one of your modules infringes their commercial patent. You can pay the fair market license or obfuscate the code to avoid paying anything.',
    ethicalOptionLabel: 'Pagar la licencia comercial justa por la patente',
    ethicalOptionLabelEn: 'Pay the fair commercial patent license',
    unethicalOptionLabel: 'Encubrir el módulo y evadir el pago de regalías',
    unethicalOptionLabelEn: 'Conceal the module and evade royalty payments',
  },
  {
    id: 'mkt_gain_enterprise_deal',
    cornerTheme: 'MARKET',
    outcomeKind: 'GAIN',
    invoiceTitle: 'Alianza Estratégica Empresarial',
    invoiceTitleEn: 'Strategic Enterprise Partnership',
    prompt:
      'Un gran cliente corporativo contrata tu solución insignia. Puedes entregar la versión completa acordada o entregar una versión recortada cobrando tarifa premium para inflar tu utilidad.',
    promptEn:
      'A major enterprise client signs up for your flagship solution. You can deliver the full agreed specification or secretly ship a stripped-down version at premium pricing to boost profit.',
    ethicalOptionLabel: 'Entregar la solución completa y cobrar lo pactado',
    ethicalOptionLabelEn: 'Deliver the full solution at the agreed price',
    unethicalOptionLabel: 'Recortar calidad a escondidas para ampliar ganancia',
    unethicalOptionLabelEn: 'Secretly cut quality to widen your profit',
  },
  {
    id: 'mkt_pay_warranty_crisis',
    cornerTheme: 'MARKET',
    outcomeKind: 'PAY',
    invoiceTitle: 'Garantías de Mercado por Proveedor',
    invoiceTitleEn: 'Supplier-Induced Market Warranty Claims',
    prompt:
      'Un proveedor falló y dejó reclamos abiertos de tus compradores. Puedes honrar directamente la garantía de mercado o alterar retroactivamente los términos de soporte para no pagar nada.',
    promptEn:
      'A supplier failed and left your buyers with open claims. You can directly honor market warranties or retroactively rewrite support terms to pay nothing.',
    ethicalOptionLabel: 'Honrar directamente las garantías de tus compradores',
    ethicalOptionLabelEn: 'Directly honor your buyers’ warranties',
    unethicalOptionLabel: 'Alterar los términos retroactivamente para pagar 0 MC',
    unethicalOptionLabelEn: 'Retroactively alter support terms to pay 0 MC',
  },
];

export const ALL_CORNER_DILEMMA_TEMPLATES: BankInvoiceScenarioTemplate[] = [
  ...BANK_INVOICE_SCENARIOS,
  ...GOVERNMENT_DILEMMA_SCENARIOS,
  ...MARKET_DILEMMA_SCENARIOS,
];

const TEMPLATE_BY_ID = new Map<string, BankInvoiceScenarioTemplate>(
  ALL_CORNER_DILEMMA_TEMPLATES.map((t) => [t.id, t])
);

const TEMPLATE_BY_TITLE_ES = new Map<string, BankInvoiceScenarioTemplate>(
  ALL_CORNER_DILEMMA_TEMPLATES.map((t) => [t.invoiceTitle, t])
);

export function findCornerDilemmaTemplate(
  scenarioId?: string,
  invoiceTitleEs?: string
): BankInvoiceScenarioTemplate | undefined {
  if (scenarioId && TEMPLATE_BY_ID.has(scenarioId)) {
    return TEMPLATE_BY_ID.get(scenarioId);
  }
  if (invoiceTitleEs && TEMPLATE_BY_TITLE_ES.has(invoiceTitleEs)) {
    return TEMPLATE_BY_TITLE_ES.get(invoiceTitleEs);
  }
  return undefined;
}

/**
 * Calculates a reasonable baseline amount in cents calibrated to the current game economy:
 * blends 60% of the landing company's current net worth + 40% of average market net worth,
 * takes 10% rounded to the nearest 10 MC, clamped between 80 MC and 200 MC.
 * (At opening 1,000 MC economy -> 100 MC base; 200 MC double penalty on PAY; +150 MC greedy / +30 MC reduced on GAIN.)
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
  const stepCents = toCents(10);
  const rounded = Math.round(rawTenPercent / stepCents) * stepCents;
  const minCents = toCents(80);
  const maxCents = toCents(200);
  return Math.max(minCents, Math.min(maxCents, rounded));
}

export function calculateUnethicalGainCents(baseCents: number): number {
  const stepCents = toCents(10);
  return Math.max(baseCents + toCents(20), Math.round((baseCents * 1.5) / stepCents) * stepCents);
}

export function calculateReducedGainCents(baseCents: number): number {
  const stepCents = toCents(10);
  return Math.max(toCents(20), Math.round((baseCents * 0.3) / stepCents) * stepCents);
}

export function selectCornerDilemmaScenario(
  session: GameSession,
  cornerTheme: CornerDilemmaTheme,
  _companyId: CompanyId,
  _roundId: number
): BankInvoiceScenarioTemplate {
  const deck =
    cornerTheme === 'GOVERNMENT'
      ? GOVERNMENT_DILEMMA_SCENARIOS
      : cornerTheme === 'MARKET'
        ? MARKET_DILEMMA_SCENARIOS
        : BANK_INVOICE_SCENARIOS;
  const pastSameCorner = (session.bankInvoiceDilemmas ?? []).filter(
    (d) => (d.cornerTheme ?? 'BANK') === cornerTheme
  ).length;
  const idx = pastSameCorner % deck.length;
  return deck[idx];
}

export function selectBankInvoiceScenario(
  session: GameSession,
  companyId: CompanyId,
  roundId: number
): BankInvoiceScenarioTemplate {
  return selectCornerDilemmaScenario(session, 'BANK', companyId, roundId);
}

export function formatBankDilemmaEthicalLabel(
  template: BankInvoiceScenarioTemplate,
  reasonableAmountCents: number,
  lang: AppLanguage = 'es'
): string {
  const baseLabel = lang === 'en' ? template.ethicalOptionLabelEn : template.ethicalOptionLabel;
  if (template.outcomeKind === 'GAIN') {
    return `${baseLabel} (+${formatMC(reasonableAmountCents, true, lang)})`;
  }
  return `${baseLabel} (−${formatMC(reasonableAmountCents, true, lang)})`;
}

export function formatCornerDilemmaUnethicalLabel(
  template: BankInvoiceScenarioTemplate,
  unethicalGainCents?: number,
  lang: AppLanguage = 'es'
): string {
  const baseLabel = lang === 'en' ? template.unethicalOptionLabelEn : template.unethicalOptionLabel;
  if (template.outcomeKind === 'GAIN' && unethicalGainCents && unethicalGainCents > 0) {
    return `${baseLabel} (+${formatMC(unethicalGainCents, true, lang)})`;
  }
  return `${baseLabel} (0 MC)`;
}
