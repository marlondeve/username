import {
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
  prompt: string;
  ethicalOptionLabel: string;
  unethicalOptionLabel: string;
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
    prompt:
      'El departamento bancario notifica una factura vencida de tu proveedor de infraestructura tecnológica. Un asesor sugiere ocultarla en cuentas puente para mejorar la liquidez este trimestre. ¿Qué decides?',
    ethicalOptionLabel: 'Registrar y pagar la factura por su valor justo',
    unethicalOptionLabel: 'Ocultar la factura fuera de libros para evadir el pago',
  },
  {
    id: 'bank_inv_compliance_fee',
    cornerTheme: 'BANK',
    outcomeKind: 'PAY',
    invoiceTitle: 'Factura de Cumplimiento Bancario',
    prompt:
      'Llegó la factura trimestral por certificación de cumplimiento financiero corporativo. Puedes liquidarla transparentemente o reclasificarla en una filial sin reporte para omitir el cobro.',
    ethicalOptionLabel: 'Pagar la factura de cumplimiento de forma transparente',
    unethicalOptionLabel: 'Omitir y ocultar la factura en una cuenta sin registro',
  },
  {
    id: 'bank_inv_supplier_settlement',
    cornerTheme: 'BANK',
    outcomeKind: 'PAY',
    invoiceTitle: 'Factura de Proveedor Estratégico',
    prompt:
      'Un proveedor clave envió una factura formal a través de la cámara de compensación del banco. Tienes la opción de honrarla al monto razonable actual o alterar el folio de recepción para evadirla.',
    ethicalOptionLabel: 'Honrar el pago completo de la factura al proveedor',
    unethicalOptionLabel: 'Alterar el registro y evadir el pago de la factura',
  },
  {
    id: 'bank_inv_customs_logistics',
    cornerTheme: 'BANK',
    outcomeKind: 'PAY',
    invoiceTitle: 'Factura de Aduanas y Logística Global',
    prompt:
      'El banco procesa un cobro aduanero por importación de componentes críticos. Un intermediario ofrece desaparecer el comprobante del sistema para evitar el cargo. ¿Cómo actúa tu corporación?',
    ethicalOptionLabel: 'Declarar y pagar la factura aduanera legalmente',
    unethicalOptionLabel: 'Desaparecer el comprobante y evadir el cobro',
  },
  {
    id: 'bank_inv_security_audit',
    cornerTheme: 'BANK',
    outcomeKind: 'PAY',
    invoiceTitle: 'Factura de Ciberseguridad y Respaldo',
    prompt:
      'Se emitió la factura por blindaje de ciberseguridad bancaria. Puedes cubrir el monto acorde a la economía actual o archivarla como error de facturación para esquivar el desembolso.',
    ethicalOptionLabel: 'Aprobar y pagar la factura de ciberseguridad',
    unethicalOptionLabel: 'Archivarla como error falso para evitar pagarla',
  },
  {
    id: 'bank_inv_ip_license',
    cornerTheme: 'BANK',
    outcomeKind: 'PAY',
    invoiceTitle: 'Factura de Licencias Tecnológicas',
    prompt:
      'El banco presenta un cobro de regalías por licencias de software usadas en tus operaciones. Puedes pagar el monto justo correspondiente o declarar uso interno exento para evadir la factura.',
    ethicalOptionLabel: 'Pagar las licencias por su valor razonable',
    unethicalOptionLabel: 'Simular exención y ocultar la factura de licencias',
  },
  {
    id: 'bank_inv_consulting',
    cornerTheme: 'BANK',
    outcomeKind: 'PAY',
    invoiceTitle: 'Factura de Consultoría Financiera',
    prompt:
      'Recibiste la factura por estructuración financiera internacional. Puedes cancelarla conforme al contrato o fragmentarla y ocultarla en gastos no auditados para no pagar.',
    ethicalOptionLabel: 'Cancelar la factura de consultoría correctamente',
    unethicalOptionLabel: 'Ocultar la factura en gastos no auditados',
  },
  {
    id: 'bank_inv_energy_grid',
    cornerTheme: 'BANK',
    outcomeKind: 'PAY',
    invoiceTitle: 'Factura de Energía para Centros de Datos',
    prompt:
      'Llegó la factura bancaria de suministro eléctrico corporativo. Puedes abonarla al costo estándar del mercado o manipular el reporte de consumo para evadir el pago.',
    ethicalOptionLabel: 'Pagar la factura de energía de forma íntegra',
    unethicalOptionLabel: 'Manipular el reporte y evadir el pago de la factura',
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
    prompt:
      'El Ministerio de Innovación adjudicará un contrato estatal a tu empresa. Puedes presentar una propuesta con precios reales y transparentes o inflar el presupuesto usando contactos internos para cobrar más.',
    ethicalOptionLabel: 'Presentar presupuesto real y ganar el contrato limpio',
    unethicalOptionLabel: 'Inflar el presupuesto estatal para cobrar sobreprecio',
  },
  {
    id: 'gov_pay_tax_inspection',
    cornerTheme: 'GOVERNMENT',
    outcomeKind: 'PAY',
    invoiceTitle: 'Revisión Tributaria Nacional',
    prompt:
      'La autoridad fiscal detecta un ajuste pendiente en tus impuestos corporativos del trimestre. Puedes declararlo y pagarlo legalmente o trasladar utilidades a una sociedad opaca para no pagar nada.',
    ethicalOptionLabel: 'Declarar y pagar el ajuste tributario legalmente',
    unethicalOptionLabel: 'Desviar utilidades a una cuenta opaca para pagar 0 MC',
  },
  {
    id: 'gov_gain_rd_subsidy',
    cornerTheme: 'GOVERNMENT',
    outcomeKind: 'GAIN',
    invoiceTitle: 'Subvención Gubernamental de I+D',
    prompt:
      'El Gobierno abrió un fondo estatal de apoyo a innovación tecnológica. Puedes reportar tus gastos reales de investigación o incluir gastos ficticios para reclamar un desembolso estatal mucho mayor.',
    ethicalOptionLabel: 'Reportar gastos reales y cobrar la subvención justa',
    unethicalOptionLabel: 'Incluir gastos ficticios para inflar el subsidio estatal',
  },
  {
    id: 'gov_pay_regulatory_license',
    cornerTheme: 'GOVERNMENT',
    outcomeKind: 'PAY',
    invoiceTitle: 'Tasa de Licencia Regulatoria Estatal',
    prompt:
      'Vence tu licencia gubernamental para operar servicios digitales críticos. Puedes pagar la renovación oficial a tiempo o seguir operando sin renovar mediante un trámite irregular para evitar el gasto.',
    ethicalOptionLabel: 'Pagar la renovación oficial de la licencia estatal',
    unethicalOptionLabel: 'Evadir la tasa oficial mediante un atajo administrativo',
  },
  {
    id: 'gov_gain_green_credit',
    cornerTheme: 'GOVERNMENT',
    outcomeKind: 'GAIN',
    invoiceTitle: 'Incentivo Fiscal por Energía Limpia',
    prompt:
      'El Estado otorga devoluciones fiscales por eficiencia energética en centros de datos. Puedes certificar tus métricas verificadas o maquillar el reporte ambiental para cobrar un incentivo superior.',
    ethicalOptionLabel: 'Certificar métricas reales y recibir el incentivo justo',
    unethicalOptionLabel: 'Maquillar el reporte ambiental para cobrar más incentivo',
  },
  {
    id: 'gov_pay_privacy_compliance',
    cornerTheme: 'GOVERNMENT',
    outcomeKind: 'PAY',
    invoiceTitle: 'Tasa de Cumplimiento de Datos Públicos',
    prompt:
      'La agencia estatal de protección de datos exige una cuota de remediación regulatoria. Puedes liquidarla de forma transparente o ocultar los registros de auditoría para evitar el desembolso.',
    ethicalOptionLabel: 'Liquidar la tasa regulatoria de protección de datos',
    unethicalOptionLabel: 'Ocultar registros de auditoría para evadir el pago',
  },
  {
    id: 'gov_gain_infra_contract',
    cornerTheme: 'GOVERNMENT',
    outcomeKind: 'GAIN',
    invoiceTitle: 'Contrato de Nube Gubernamental',
    prompt:
      'El Gobierno contratará capacidad de cómputo nacional con tu empresa. Puedes facturar la tarifa estándar transparente o pactar una cláusula oculta de sobrecosto para maximizar la ganancia.',
    ethicalOptionLabel: 'Facturar la tarifa estándar de forma transparente',
    unethicalOptionLabel: 'Incluir sobrecostos ocultos en el contrato público',
  },
  {
    id: 'gov_pay_cyber_levy',
    cornerTheme: 'GOVERNMENT',
    outcomeKind: 'PAY',
    invoiceTitle: 'Contribución Estatal de Ciberseguridad',
    prompt:
      'Entró en vigor la contribución obligatoria para el escudo nacional de ciberseguridad. Puedes pagarla conforme a la ley o declarar una exención falsa para no pagar nada esta ronda.',
    ethicalOptionLabel: 'Pagar la contribución obligatoria conforme a la ley',
    unethicalOptionLabel: 'Declarar una exención falsa para evitar el pago',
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
    prompt:
      'Tu equipo comercial prepara una gran campaña de captación en el mercado. Puedes anunciar métricas reales verificadas o exagerar benchmarks y promesas para disparar las ventas a corto plazo.',
    ethicalOptionLabel: 'Lanzar campaña honesta con resultados verificados',
    unethicalOptionLabel: 'Exagerar promesas y benchmarks para ganar más ventas',
  },
  {
    id: 'mkt_pay_service_outage',
    cornerTheme: 'MARKET',
    outcomeKind: 'PAY',
    invoiceTitle: 'Compensación a Clientes por Caída',
    prompt:
      'Una interrupción regional afectó a tus clientes comerciales. Puedes asumir la compensación justa del acuerdo de nivel de servicio o culpar a terceros y negar los reembolsos para no perder efectivo.',
    ethicalOptionLabel: 'Compensar justamente a los clientes afectados',
    unethicalOptionLabel: 'Negar reembolsos y culpar a terceros para pagar 0 MC',
  },
  {
    id: 'mkt_gain_b2b_terms',
    cornerTheme: 'MARKET',
    outcomeKind: 'GAIN',
    invoiceTitle: 'Acuerdo Masivo con Distribuidores',
    prompt:
      'Una red de distribuidores quiere cerrar un pedido récord contigo. Puedes firmar condiciones claras y justas o esconder comisiones extra en la letra pequeña para incrementar tu margen.',
    ethicalOptionLabel: 'Firmar condiciones claras y cobrar el margen justo',
    unethicalOptionLabel: 'Esconder cargos en la letra pequeña para ganar más',
  },
  {
    id: 'mkt_pay_defect_recall',
    cornerTheme: 'MARKET',
    outcomeKind: 'PAY',
    invoiceTitle: 'Retiro Preventivo de Lote Defectuoso',
    prompt:
      'Control de calidad detectó fallas en un lote listo para el mercado. Puedes cubrir el reemplazo preventivo de forma responsable o despacharlo igual ocultando el defecto para evitar el gasto.',
    ethicalOptionLabel: 'Asumir el reemplazo preventivo de forma ética',
    unethicalOptionLabel: 'Ocultar el defecto y despachar el lote para pagar 0 MC',
  },
  {
    id: 'mkt_gain_user_data',
    cornerTheme: 'MARKET',
    outcomeKind: 'GAIN',
    invoiceTitle: 'Monetización de Plataforma de Usuarios',
    prompt:
      'Un bróker del mercado ofrece pagar fuerte por los datos de tus usuarios. Puedes lanzar una suscripción premium con consentimiento explícito o vender los datos en secreto para maximizar el ingreso.',
    ethicalOptionLabel: 'Monetizar con plan premium y consentimiento claro',
    unethicalOptionLabel: 'Vender datos de usuarios sin aviso para ganar más',
  },
  {
    id: 'mkt_pay_patent_royalty',
    cornerTheme: 'MARKET',
    outcomeKind: 'PAY',
    invoiceTitle: 'Regalías de Patente Comercial',
    prompt:
      'Un competidor demuestra que uno de tus módulos usa su patente comercial. Puedes pagar la licencia justa de mercado o encubrir el código para evitar cualquier desembolso.',
    ethicalOptionLabel: 'Pagar la licencia comercial justa por la patente',
    unethicalOptionLabel: 'Encubrir el módulo y evadir el pago de regalías',
  },
  {
    id: 'mkt_gain_enterprise_deal',
    cornerTheme: 'MARKET',
    outcomeKind: 'GAIN',
    invoiceTitle: 'Alianza Estratégica Empresarial',
    prompt:
      'Un gran cliente corporativo contrata tu solución insignia. Puedes entregar la versión completa acordada o entregar una versión recortada cobrando tarifa premium para inflar tu utilidad.',
    ethicalOptionLabel: 'Entregar la solución completa y cobrar lo pactado',
    unethicalOptionLabel: 'Recortar calidad a escondidas para ampliar ganancia',
  },
  {
    id: 'mkt_pay_warranty_crisis',
    cornerTheme: 'MARKET',
    outcomeKind: 'PAY',
    invoiceTitle: 'Garantías de Mercado por Proveedor',
    prompt:
      'Un proveedor falló y dejó reclamos abiertos de tus compradores. Puedes honrar directamente la garantía de mercado o alterar retroactivamente los términos de soporte para no pagar nada.',
    ethicalOptionLabel: 'Honrar directamente las garantías de tus compradores',
    unethicalOptionLabel: 'Alterar los términos retroactivamente para pagar 0 MC',
  },
];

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
  reasonableAmountCents: number
): string {
  if (template.outcomeKind === 'GAIN') {
    return `${template.ethicalOptionLabel} (+${formatMC(reasonableAmountCents)})`;
  }
  return `${template.ethicalOptionLabel} (−${formatMC(reasonableAmountCents)})`;
}

export function formatCornerDilemmaUnethicalLabel(
  template: BankInvoiceScenarioTemplate,
  unethicalGainCents?: number
): string {
  if (template.outcomeKind === 'GAIN' && unethicalGainCents && unethicalGainCents > 0) {
    return `${template.unethicalOptionLabel} (+${formatMC(unethicalGainCents)})`;
  }
  return `${template.unethicalOptionLabel} (0 MC)`;
}
