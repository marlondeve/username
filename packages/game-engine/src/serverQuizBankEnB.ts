export interface LocalizedQuizCopyB {
  question: string;
  options: [string, string, string, string];
  explanation: string;
}

export const SERVER_QUIZ_BANK_EN_B: Record<string, LocalizedQuizCopyB> = {
  // === MODERNA (continued: Oncology Lab, Vaccine Research, Therapeutics Lab) ===
  onco_1: {
    question: 'What does personalized mRNA-based cancer immunotherapy aim to achieve?',
    options: [
      "Train the patient's immune system to recognize mutations specific to their tumor",
      'Replace all surgery with common antibiotics',
      'Manufacture 3D-printed metal prosthetics',
      'Sequence banking data',
    ],
    explanation: "Individualized therapies encode neoantigens unique to the patient's own tumor.",
  },
  onco_2: {
    question: 'What initial step is required to design an individualized neoantigen therapy (INT) at Moderna?',
    options: [
      'A dental X-ray',
      "Sequencing the genetic profile of the patient's tumor and identifying neoantigens using AI",
      'Measuring blood pressure only',
      'Choosing an identical formula for all cancer types',
    ],
    explanation: 'Bioinformatics and AI select the most immunogenic mutations in the tumor.',
  },
  onco_3: {
    question: 'What type of medications are mRNA oncology therapies commonly combined with in clinical trials?',
    options: [
      'Basic vitamins',
      'Topical painkillers',
      'Immune checkpoint inhibitors (such as anti-PD-1 antibodies)',
      'Cough syrups',
    ],
    explanation: 'Combining personalized mRNA with checkpoint inhibitors enhances the antitumor response.',
  },
  onco_4: {
    question: 'What key operational challenge does manufacturing personalized immunotherapies face?',
    options: [
      'Producing a single giant batch for millions',
      'Using conventional kitchen refrigeration',
      'Avoiding the use of sequencers',
      'Manufacturing fast, precise individual batches for each patient within just a few weeks',
    ],
    explanation: 'It requires agile, highly automated "batch-of-one" manufacturing.',
  },
  vacc_1: {
    question: "What is the purpose of Moderna's Vaccine Research division?",
    options: [
      'Develop prophylactic mRNA vaccines against respiratory viruses and emerging pathogens',
      'Build electric motors for vehicles',
      'Develop industrial control systems',
      'Manage international B2B payments',
    ],
    explanation: 'It researches next-generation vaccines such as RSV, influenza, CMV, and combination vaccines.',
  },
  vacc_2: {
    question: 'What advantage does a combination mRNA vaccine (for example, flu + COVID) offer?',
    options: [
      'It requires 10 separate injections',
      'It can encode multiple antigens in a single formulation, improving adherence and coverage',
      'It eliminates the need for clinical studies',
      'It does not trigger antibodies',
    ],
    explanation: 'mRNA makes it easier to combine multiple antigenic instructions into a single dose.',
  },
  vacc_3: {
    question: 'Which clinical phase evaluates the efficacy and safety of a vaccine in thousands of volunteers prior to approval?',
    options: [
      'Preclinical phase on paper',
      'Phase 0',
      'Phase 3 clinical trial',
      'Unregistered post-market sales',
    ],
    explanation: 'Phase 3 confirms statistical efficacy and the safety profile at large scale.',
  },
  vacc_4: {
    question: 'Which major respiratory pathogen already has an approved mRNA vaccine beyond COVID-19?',
    options: [
      'Dental cavities',
      'Myopia',
      'Bone fracture',
      'Respiratory Syncytial Virus (RSV)',
    ],
    explanation: 'Moderna received approval for its mRNA vaccine against RSV (mRESVIA).',
  },
  thera_1: {
    question: "Beyond vaccines, what types of conditions does Moderna's Therapeutics Lab focus on?",
    options: [
      'Rare genetic diseases, metabolic disorders, and autoimmune conditions',
      'Car body repair',
      'Corporate network cybersecurity',
      'Launching satellite constellations',
    ],
    explanation: 'Therapeutic mRNA aims to replace deficient or defective proteins in rare diseases.',
  },
  thera_2: {
    question: 'How does an mRNA protein-replacement therapy treat a rare metabolic disease?',
    options: [
      "By removing the patient's liver",
      'By delivering the correct mRNA so cells produce the missing enzyme',
      'By applying continuous external radiation',
      'By changing the blood type',
    ],
    explanation: 'It temporarily restores the functional enzyme directly inside target cells.',
  },
  thera_3: {
    question: 'What operational difference do rare-disease therapies have compared with seasonal vaccines?',
    options: [
      'They are administered once in history with no follow-up',
      'They do not require purity testing',
      'They typically require repeated chronic dosing with high tolerability and tissue targeting',
      'They are only sold over the counter in supermarkets',
    ],
    explanation: 'As chronic therapies, repeat-dose safety and precise targeting are essential.',
  },
  thera_4: {
    question: 'Why do therapies for rare diseases carry high economic value when clinically successful?',
    options: [
      'Because no patients exist',
      'Because they cost less than 1 cent to design',
      'Because they do not need regulatory approval',
      'Because they address serious medical needs with no effective alternatives',
    ],
    explanation: 'Solving rare diseases with no cure creates high clinical impact and therapeutic value.',
  },

  // === BYD ===
  blade_1: {
    question: 'What battery chemistry does the renowned Blade Battery developed by BYD use?',
    options: [
      'Lithium Iron Phosphate (LFP)',
      'Traditional lead-acid',
      'Legacy nickel-cadmium',
      'Liquid hydrogen fuel',
    ],
    explanation: 'The Blade Battery is an LFP battery with exceptionally high thermal safety and long service life.',
  },
  blade_2: {
    question: 'Why did the Blade Battery become famous in the nail penetration test?',
    options: [
      'Because it exploded faster than others',
      'Because it withstood puncture without emitting smoke or fire and maintained a low surface temperature',
      'Because it recharged itself upon being punctured',
      'Because it is made of hollow plastic',
    ],
    explanation: 'It passed the demanding puncture test while preventing thermal runaway and fire.',
  },
  blade_3: {
    question: 'What packaging innovation improves the volumetric energy density of the Blade Battery?',
    options: [
      'Loose cylindrical cells in wooden boxes',
      'Removable AA-style batteries',
      'Long "blade"-shaped cells integrated via Cell-to-Pack (CTP), eliminating intermediate modules',
      'Water tanks placed between cells',
    ],
    explanation: 'The Cell-to-Pack format unlocks over 50% more usable space and adds structural rigidity.',
  },
  blade_4: {
    question: 'What environmental and cost advantage does the LFP chemistry of the Blade Battery provide?',
    options: [
      'It uses large amounts of platinum',
      'It requires enriched uranium',
      'It only lasts 100 charge cycles',
      'It eliminates cobalt and nickel, lowering costs and improving durability',
    ],
    explanation: 'By avoiding cobalt, it is more affordable, more ethical, and supports thousands of charge cycles.',
  },
  seal_1: {
    question: 'What type of vehicle is the BYD Seal EV?',
    options: [
      'Next-generation sporty electric sedan built on e-Platform 3.0',
      'Diesel agricultural tractor',
      'Twin-engine commercial airplane',
      'Container ship',
    ],
    explanation: 'The BYD Seal is a 100% electric sedan offering high performance and advanced aerodynamics.',
  },
  seal_2: {
    question: 'Which structural architecture integrates the battery directly into the chassis of the BYD Seal?',
    options: [
      'Body-on-wood',
      'Cell-to-Body (CTB)',
      'Tubular PVC chassis',
      'Roof-mounted battery',
    ],
    explanation: 'Cell-to-Body turns the Blade Battery pack into a structural part of the vehicle floor.',
  },
  seal_3: {
    question: 'What advantage does the CTB architecture provide in the BYD Seal EV?',
    options: [
      'It makes the car taller and less stable',
      'It reduces torsional rigidity',
      'It increases structural rigidity, crash safety, and interior space',
      'It prevents the use of regenerative braking',
    ],
    explanation: 'It increases torsional stiffness and lowers the center of gravity for better handling.',
  },
  seal_4: {
    question: 'Which element of e-Platform 3.0 improves the winter driving range of the BYD Seal?',
    options: [
      'An internal coal stove',
      'Sealed windows with no climate control',
      'Airless solid tires',
      'An integrated high-efficiency heat pump',
    ],
    explanation: 'The heat pump captures waste heat to warm the cabin while consuming far less battery power.',
  },
  dolphin_1: {
    question: 'Which automotive market segment does the BYD Dolphin EV primarily target?',
    options: [
      'Affordable, high-efficiency compact urban electric vehicle',
      '8-meter armored limousine',
      'Autonomous mining truck',
      'Lunar space vehicle',
    ],
    explanation: 'The Dolphin EV democratizes electric mobility with low urban operating costs.',
  },
  dolphin_2: {
    question: "What powertrain technology does BYD integrate into the Dolphin's e-Platform 3.0 to save space and weight?",
    options: [
      '7-speed manual gearbox',
      'Highly integrated 8-in-1 electric powertrain',
      'Dual internal combustion engines',
      'External belt drive',
    ],
    explanation: 'The 8-in-1 system unifies the motor, inverter, reducer, BMS, and charger with high efficiency.',
  },
  dolphin_3: {
    question: 'What practical feature allows the BYD Dolphin to power external electrical devices from its battery?',
    options: [
      'Radar mode',
      'Satellite link',
      'V2L (Vehicle-to-Load)',
      'Ray Tracing',
    ],
    explanation: 'V2L turns the vehicle into a mobile power source for external equipment.',
  },
  dolphin_4: {
    question: 'Why does BYD achieve highly competitive pricing on mass-market models like the Dolphin EV?',
    options: [
      'Because it does not include batteries',
      'Because it is only sold in one country',
      'Because it omits electric brakes',
      'Because of its deep vertical integration, manufacturing its own batteries, chips, and motors',
    ],
    explanation: 'Controlling cells, semiconductors, and assembly in-house optimizes margins and pricing.',
  },
  u8_1: {
    question: 'What mechanically distinguishes the BYD Yangwang U8 luxury SUV?',
    options: [
      'Four independent electric motors (one per wheel) on the e4 platform',
      'A single two-cylinder engine',
      'Front-wheel drive only',
      'Absence of electronic suspension',
    ],
    explanation: 'The four independent motors enable precise torque vectoring at each wheel.',
  },
  u8_2: {
    question: 'What signature maneuver can the Yangwang U8 perform thanks to its four independent motors?',
    options: [
      'Vertical supersonic flight',
      'Tank turn (360° rotation in place around its own axis)',
      'Teleportation',
      'Traveling on railway tracks',
    ],
    explanation: 'Spinning the left and right wheels in opposite directions lets it pivot on the spot.',
  },
  u8_3: {
    question: 'What extraordinary emergency capability did the Yangwang U8 demonstrate in deep floodwaters?',
    options: [
      'Deploying retractable wings',
      'Turning into a gasoline speedboat',
      'Temporary emergency flotation and controlled forward movement in deep water',
      'Permanently shutting down the vehicle',
    ],
    explanation: 'Its IP68 sealing and torque vectoring let it float and maneuver briefly in emergencies.',
  },
  u8_4: {
    question: "What role does the Yangwang sub-brand play in BYD's corporate strategy?",
    options: [
      'Competing in basic bicycles',
      'Selling used spare parts',
      'Abandoning electric vehicles',
      'Positioning BYD in the ultra-premium segment while showcasing technological leadership',
    ],
    explanation: "Yangwang elevates BYD's brand prestige and profit margins in the ultra-luxury tier.",
  },

  // === CROWDSTRIKE ===
  fxdr_1: {
    question: 'What does the acronym XDR stand for in CrowdStrike Falcon XDR?',
    options: [
      'Extended Detection and Response',
      'Extra Data Replication',
      'External Disk Recovery',
      'Extreme Display Resolution',
    ],
    explanation: 'XDR correlates telemetry across endpoints, networks, identities, and the cloud to stop attacks.',
  },
  fxdr_2: {
    question: 'What key advantage does the single lightweight sensor of the CrowdStrike Falcon platform provide?',
    options: [
      'It requires rebooting the PC every hour',
      'It runs cloud-natively with minimal local overhead and eliminates multiple heavy agents',
      'It disables internet access',
      'It only scans audio files',
    ],
    explanation: 'A single lightweight agent unifies security modules while minimizing friction on endpoints.',
  },
  fxdr_3: {
    question: 'What critical metric does Falcon XDR aim to minimize during a ransomware attempt?',
    options: [
      'Screen size',
      'Typing speed',
      'Attacker dwell time and time to detect/contain threats',
      'Battery capacity',
    ],
    explanation: 'Detecting and isolating threats within minutes prevents lateral movement and mass encryption.',
  },
  fxdr_4: {
    question: 'How does Falcon XDR improve the productivity of a SOC (Security Operations Center) team?',
    options: [
      'By sending duplicate alerts without context',
      'By deleting audit logs',
      'By locking out administrators',
      'By correlating disparate events into prioritized incidents and automating responses',
    ],
    explanation: 'It reduces alert fatigue by unifying signals from multiple sources into a single incident story.',
  },
  charlotte_1: {
    question: 'What is Charlotte AI within the CrowdStrike platform?',
    options: [
      'A generative AI cybersecurity analyst that accelerates investigations and response',
      'An autonomous electric vehicle',
      'A cargo space capsule',
      'An industrial electrical controller',
    ],
    explanation: 'Charlotte AI lets teams query threats, classify alerts, and speed up triage in natural language.',
  },
  charlotte_2: {
    question: 'How does Charlotte AI assist junior analysts in a cybersecurity operations center?',
    options: [
      'By eliminating passwords',
      'By translating natural-language questions into complex queries and actionable summaries',
      'By uninstalling antivirus software',
      'By printing logs on paper',
    ],
    explanation: 'It enables investigating complex incidents without mastering advanced query syntax on day one.',
  },
  charlotte_3: {
    question: 'What differentiated data trains and powers Charlotte AI?',
    options: [
      'Public cooking recipes',
      'Weather forecasts',
      'Threat intelligence and millions of decisions from expert CrowdStrike analysts',
      'Real estate prices',
    ],
    explanation: 'It builds on global threat telemetry and the expertise of the Falcon OverWatch team.',
  },
  charlotte_4: {
    question: 'What is the primary operational savings of integrating Charlotte AI into the SOC?',
    options: [
      'Fuel savings',
      'Smaller hard drives',
      'Eliminating Wi-Fi networks',
      'Saving hours of manual investigation per incident through much faster triage',
    ],
    explanation: 'It accelerates the evaluation and containment of critical alerts from hours down to minutes.',
  },
  fcloud_1: {
    question: 'What does CrowdStrike Falcon Cloud Security (CNAPP) primarily protect?',
    options: [
      'Cloud workloads, containers, Kubernetes, and multi-cloud configurations',
      'Only offline local printers',
      'Space communications satellites',
      'Automotive lithium batteries',
    ],
    explanation: 'It delivers end-to-end protection from code to runtime across AWS, Azure, and GCP.',
  },
  fcloud_2: {
    question: 'What typical cloud risk does the CSPM module inside Falcon Cloud Security detect?',
    options: [
      'Low office printer ink',
      'Misconfigurations such as exposed public buckets or excessive permissions',
      'Tire failures',
      'Household voltage drops',
    ],
    explanation: 'CSPM continuously audits security posture to close configuration gaps.',
  },
  fcloud_3: {
    question: 'What does securing the "code-to-cloud" lifecycle mean?',
    options: [
      'Writing code without a compiler',
      'Migrating everything to offline servers',
      'Detecting vulnerabilities in repositories and images before deployment and monitoring them at runtime',
      'Uploading plaintext passwords to Git',
    ],
    explanation: 'It combines early prevention in CI/CD with active runtime protection.',
  },
  fcloud_4: {
    question: 'Why is combining agentless visibility with agent-based protection valuable?',
    options: [
      'To consume more CPU',
      'To hide servers',
      'To disable the firewall',
      'To instantly discover cloud assets while actively protecting critical workloads in real time',
    ],
    explanation: 'It unifies immediate multi-cloud discovery with active blocking at runtime.',
  },
  fident_1: {
    question: 'What critical attack vector does CrowdStrike Falcon Identity Protection combat?',
    options: [
      'Credential theft, identity abuse, and lateral movement across Active Directory / SSO',
      'Physical damage to undersea cables',
      'Mechanical engine wear',
      'Weather interference on radar systems',
    ],
    explanation: 'Most modern intrusions rely on stolen credentials rather than pure malware.',
  },
  fident_2: {
    question: 'Which modern security approach does Falcon Identity reinforce?',
    options: [
      'Blind trust on the internal network',
      'Zero Trust (continuously verifying identity, context, and risk on every access request)',
      'A single shared password for the whole company',
      'Open access without authentication',
    ],
    explanation: 'It assesses risk in real time and can enforce MFA or block anomalous access.',
  },
  fident_3: {
    question: 'Which malicious tactic does Falcon Identity detect when an attacker escalates privileges on a network?',
    options: [
      'JPG image compression',
      'Routine clock synchronization',
      'Credential attacks such as Pass-the-Hash, Kerberoasting, or privileged account abuse',
      'Double-sided printing',
    ],
    explanation: 'It identifies anomalous authentication behavior and privilege escalation.',
  },
  fident_4: {
    question: 'What preventive action can Falcon Identity trigger in response to a suspicious login?',
    options: [
      'Erase the customer database',
      'Shut down the entire data center',
      'Email the password',
      'Require step-up multi-factor authentication (MFA) or automatically block the session',
    ],
    explanation: 'It enforces adaptive policies in real time without slowing down legitimate users.',
  },

  // === STRIPE ===
  spay_1: {
    question: 'What does Stripe Payments primarily offer digital businesses?',
    options: [
      'Global API infrastructure to accept and process online payments in multiple currencies',
      'Graphics card manufacturing',
      'Biotech vaccine production',
      'Space rocket launches',
    ],
    explanation: 'Stripe Payments processes cards, wallets, and local payment methods through developer-friendly APIs.',
  },
  spay_2: {
    question: 'How does Stripe Payments primarily generate revenue?',
    options: [
      'By selling electric cars',
      'By charging a small percentage plus a fixed fee on each processed transaction',
      'By leasing tactical drones',
      'By selling residential electricity',
    ],
    explanation: 'Its transaction-based model scales directly with total payment volume (TPV).',
  },
  spay_3: {
    question: "Why does optimizing authorization rates in Stripe Payments increase a merchant's revenue?",
    options: [
      'Because it charges the customer twice',
      'Because it eliminates product shipping',
      'Because it reduces false declines on legitimate payments, recovering sales that would otherwise be lost',
      'Because it disables banking security',
    ],
    explanation: 'Features like Adaptive Acceptance and Network Tokens increase valid payment approvals.',
  },
  spay_4: {
    question: 'What advantage does Stripe Checkout offer e-commerce businesses?',
    options: [
      'It forces teams to write everything in assembly',
      'It only accepts physical cash',
      'It does not support mobile devices',
      'A prebuilt, conversion-optimized payment page supporting Apple Pay, Google Pay, and cards',
    ],
    explanation: 'It cuts integration time and maximizes conversion on both mobile and desktop.',
  },
  sbill_1: {
    question: 'Which business model is Stripe Billing specifically designed for?',
    options: [
      'Recurring subscriptions, SaaS, and usage-based billing',
      'One-off cash real estate sales',
      'Wind turbine control',
      'Industrial robot training',
    ],
    explanation: 'It automates monthly/annual plans, proration, metered billing, and recurring collection.',
  },
  sbill_2: {
    question: 'What key SaaS challenge does the Smart Retries feature in Stripe Billing address?',
    options: [
      'Lack of graphic design',
      'Involuntary customer churn caused by failed card payments',
      'Slow satellite networks',
      'Physical server costs',
    ],
    explanation: 'It uses machine learning to retry failed charges at the time most likely to succeed.',
  },
  sbill_3: {
    question: 'What does usage-based billing enable in Stripe Billing?',
    options: [
      'Charging everyone the same flat amount without measuring anything',
      'Eliminating invoices',
      'Dynamically billing based on actual consumption (e.g., AI tokens, API calls, or GB)',
      'Preventing plan changes',
    ],
    explanation: 'It is ideal for AI and cloud companies that bill based on exact consumption.',
  },
  sbill_4: {
    question: 'What does the Stripe Billing Customer Portal make possible?',
    options: [
      'Rewriting backend source code',
      "Accessing other customers' accounts",
      'Changing global system prices',
      'Letting customers update cards, download invoices, and manage their own subscriptions',
    ],
    explanation: 'It reduces support tickets by enabling secure subscription self-service.',
  },
  sconn_1: {
    question: 'What type of businesses directly rely on Stripe Connect?',
    options: [
      'Marketplaces and multi-party platforms that collect payments and route funds to sellers',
      'Semiconductor factories with no online sales',
      'Laboratories with no third-party billing',
      'Lunar exploration satellites',
    ],
    explanation: 'Connect handles multi-party payment flows such as rideshare, delivery, and marketplace apps.',
  },
  sconn_2: {
    question: 'What critical regulatory burden does Stripe Connect simplify for a marketplace?',
    options: [
      'Aviation licenses',
      'Seller onboarding, identity verification (KYC), and tax compliance',
      'Electric vehicle homologation',
      'Clinical trial permits',
    ],
    explanation: 'It automates KYC/AML verification and tax reporting for thousands of connected sellers.',
  },
  sconn_3: {
    question: 'How does Stripe Connect allow a software platform to monetize payments?',
    options: [
      'By printing its own currency',
      'By withholding all payouts from the seller',
      'By automatically collecting a platform fee on each split transaction',
      'By accepting cash only',
    ],
    explanation: 'It automatically splits each payment between the seller and the platform commission.',
  },
  sconn_4: {
    question: 'What advantage do Instant Payouts offer in Stripe Connect?',
    options: [
      'They take 30 business days',
      'They only operate during a 2-hour window',
      'They require paper checks',
      'They allow drivers or sellers to receive their earnings within minutes',
    ],
    explanation: 'It boosts provider and seller retention on the platform.',
  },
  sradar_1: {
    question: 'What is the primary function of Stripe Radar?',
    options: [
      'Detect and block fraudulent payments in real time using machine learning',
      'Track aircraft in airspace',
      'Measure distance in autonomous vehicles',
      'Manage cloud file storage',
    ],
    explanation: 'Radar scores the risk of every transaction in milliseconds to stop fraud.',
  },
  sradar_2: {
    question: 'Why do Stripe Radar models achieve such high accuracy against fraud?',
    options: [
      'Because they block 100% of cards',
      'Because they learn from signals across millions of businesses and billions of payments on the Stripe network',
      'Because they manually review every purchase by phone',
      'Because they only allow purchases under $1',
    ],
    explanation: 'The global scale of the Stripe network enables immediate identification of compromised cards.',
  },
  sradar_3: {
    question: 'What hidden cost does Stripe Radar help online merchants avoid?',
    options: [
      'Office electricity bills',
      'Port tariffs',
      'Chargebacks, card-network fines, and lost merchandise',
      'Design software licenses',
    ],
    explanation: "Fraudulent chargebacks hurt both a merchant's financial margins and reputation.",
  },
  sradar_4: {
    question: 'What can risk teams configure in Stripe Radar for Fraud Teams?',
    options: [
      "The bank's logo design",
      'The national interest rate',
      "Any user's credit limit",
      'Custom rules, block/allow lists, and manual review queues for suspicious payments',
    ],
    explanation: 'It combines automated AI risk scoring with business-specific custom rules.',
  },

  // === SIEMENS ===
  sgrid_1: {
    question: "What do Siemens' Smart Grid (Grid Software) solutions modernize?",
    options: [
      'Intelligent power grids with digital monitoring, automation, and bidirectional energy management',
      'Entertainment social networks',
      'Space launch systems',
      'Generative video platforms',
    ],
    explanation: 'It digitizes substations and distribution to integrate renewables and electric vehicles.',
  },
  sgrid_2: {
    question: 'Why do modern power grids need Smart Grid software amid the growth of solar and EVs?',
    options: [
      'Because nobody consumes electricity anymore',
      'To balance bidirectional power flows and prevent overloads or blackouts',
      'To disconnect solar panels',
      'To eliminate digital meters',
    ],
    explanation: 'With distributed generation and EV charging, the grid requires real-time balancing.',
  },
  sgrid_3: {
    question: 'What does a "self-healing grid" managed by Siemens achieve?',
    options: [
      'It physically replaces utility poles on its own',
      'It shuts down the entire city over a minor fault',
      'It detects faults, isolates the affected section, and automatically reroutes power within seconds',
      'It doubles electricity rates during emergencies',
    ],
    explanation: 'It drastically reduces both the duration of outages and the number of affected customers.',
  },
  sgrid_4: {
    question: 'What advantage does a digital twin of the electrical grid provide in Siemens Smart Grid?',
    options: [
      'Printing vintage maps',
      'Disabling electrical protection relays',
      'Increasing transmission losses',
      'Simulating demand growth and planning grid investments with precision',
    ],
    explanation: 'It lets operators anticipate bottlenecks before building new physical infrastructure.',
  },
  xcel_1: {
    question: 'What is Siemens Xcelerator?',
    options: [
      'An open digital business platform integrating industrial software, IoT, and a partner ecosystem',
      'A sports car model',
      'A gaming graphics processor',
      'A closed-source cryptocurrency',
    ],
    explanation: 'Xcelerator accelerates digital transformation across industry, buildings, and energy grids.',
  },
  xcel_2: {
    question: 'What commercial model does Siemens Xcelerator promote in the industrial sector?',
    options: [
      'Paper-only sales',
      'Interoperable industrial software and modular solutions delivered as a service (SaaS)',
      'Equipment with no connectivity or APIs',
      'Manual maintenance without sensors only',
    ],
    explanation: 'It turns complex industrial tools into connected, scalable, cloud-ready modules.',
  },
  xcel_3: {
    question: 'What technological convergence does Xcelerator unite to modernize factories?',
    options: [
      'Steam engines and the telegraph',
      'Printed spreadsheets only',
      'The physical world (OT — machines) with the digital world (IT — software, AI, and digital twins)',
      'Closed networks with no standards',
    ],
    explanation: 'IT/OT convergence enables smart automation and predictive maintenance.',
  },
  xcel_4: {
    question: 'What role does the Marketplace play within Siemens Xcelerator?',
    options: [
      'Selling fresh groceries',
      'Auctioning antiques',
      'Blocking external developers',
      'Connecting industrial customers with certified solutions from Siemens and third-party partners',
    ],
    explanation: 'It makes it easy to discover, test, and integrate compatible digital industrial solutions.',
  },
  simatic_1: {
    question: "What is Siemens' SIMATIC product family renowned for worldwide?",
    options: [
      'Programmable logic controllers (PLCs) and industrial automation systems',
      'Consumer mobile phones',
      'Music streaming platforms',
      'Crewed spacecraft',
    ],
    explanation: 'SIMATIC is a global standard in factory and production-line automation.',
  },
  simatic_2: {
    question: 'Which integrated engineering environment does Siemens use to program SIMATIC controllers?',
    options: [
      'Photoshop',
      'TIA Portal (Totally Integrated Automation Portal)',
      'Blender',
      'Excel Macros',
    ],
    explanation: 'TIA Portal unifies programming for PLCs, HMI panels, and drives.',
  },
  simatic_3: {
    question: 'What vital function does a SIMATIC S7 PLC perform in an automotive or pharmaceutical plant?',
    options: [
      'Sending email marketing campaigns',
      'Designing corporate logos',
      'Controlling sensors, actuators, and processes with deterministic real-time reliability',
      'Processing credit card payments',
    ],
    explanation: 'PLCs guarantee deterministic response times during continuous 24/7 operation.',
  },
  simatic_4: {
    question: 'What modern advancement does Siemens introduce with SIMATIC Industrial Edge?',
    options: [
      'Removing digital sensors',
      'Operating without any code',
      'Disconnecting factories from data analytics',
      'Running analytics and AI directly alongside plant-floor machines with low latency',
    ],
    explanation: 'Industrial Edge analyzes machine data locally for predictive maintenance and quality control.',
  },
  sinamics_1: {
    question: "What type of equipment makes up Siemens' SINAMICS family?",
    options: [
      'Electric drives and variable frequency drives for precise industrial motor control',
      'Aerial surveillance drones',
      'Personal laptop antivirus software',
      'Biotech vaccines',
    ],
    explanation: 'SINAMICS controls the speed, torque, and position of electric motors across industry.',
  },
  sinamics_2: {
    question: 'What major energy benefit does a SINAMICS variable frequency drive deliver on pumps and fans?',
    options: [
      'It increases electricity consumption by 50%',
      'It matches motor speed to actual load, saving substantial amounts of electricity',
      'It keeps the motor running at a fixed 100% speed at all times',
      'It replaces electricity with coal',
    ],
    explanation: 'Avoiding constant full-speed operation drastically reduces energy consumption.',
  },
  sinamics_3: {
    question: 'In which demanding applications are high-precision SINAMICS drives used?',
    options: [
      'Sending emails',
      'Mobile retail banking apps',
      'Robotics, conveyor belts, cranes, machine tools, and packaging lines',
      'Basic web browsing',
    ],
    explanation: 'They deliver synchronized, safe motion control in demanding industrial machinery.',
  },
  sinamics_4: {
    question: 'What regenerative function can SINAMICS drives incorporate when braking heavy loads?',
    options: [
      'Always dissipating all energy as smoke',
      'Halting the entire factory',
      'Disconnecting the PLC',
      'Feeding braking energy back into the internal power grid to boost efficiency',
    ],
    explanation: 'Regeneration recovers kinetic energy during deceleration in cranes and presses.',
  },

  // === IBM ===
  iq_1: {
    question: 'What fundamental unit of information do IBM Quantum systems process?',
    options: [
      'Qubits (quantum bits capable of superposition and entanglement)',
      'Optical compact discs',
      'Cardboard punch cards',
      'Analog AM radio signals',
    ],
    explanation: 'Qubits allow exploring exponentially large computational spaces.',
  },
  iq_2: {
    question: "What is the name of IBM's popular open-source SDK for programming quantum circuits?",
    options: [
      'CUDA',
      'Qiskit',
      'Stripe.js',
      'Lattice',
    ],
    explanation: 'Qiskit is the leading Python ecosystem for building and running quantum circuits.',
  },
  iq_3: {
    question: "What extreme physical condition do IBM's superconducting quantum processors require?",
    options: [
      'Oven temperatures of 500 °C',
      'Immersion in salt water',
      'Cryogenic cooling near absolute zero (millikelvins)',
      'Direct sunlight exposure',
    ],
    explanation: 'Dilution refrigerators maintain superconducting qubits at around 15 millikelvins.',
  },
  iq_4: {
    question: 'In which fields is the greatest future impact of IBM Quantum expected?',
    options: [
      'Basic word processing',
      'MP3 audio playback',
      'Changing desktop wallpapers',
      'Molecular simulation for materials and drugs, complex optimization, and cryptography',
    ],
    explanation: 'Quantum chemistry and combinatorial optimization are key domains for quantum advantage.',
  },
  wx_1: {
    question: 'What is the core value proposition of the IBM watsonx platform?',
    options: [
      'An enterprise platform for AI, data management (lakehouse), and responsible model governance',
      'Manufacturing urban electric cars',
      'An internet satellite constellation',
      'An electric controller for cranes',
    ],
    explanation: 'watsonx integrates watsonx.ai, watsonx.data, and watsonx.governance for enterprises.',
  },
  wx_2: {
    question: 'What does the watsonx.governance pillar specifically solve for large enterprises?',
    options: [
      'Printing business cards',
      'Monitoring bias, drift, regulatory compliance, and traceability of AI models',
      'Manufacturing LFP batteries',
      'Processing physical card payments',
    ],
    explanation: 'Governance and auditing are essential for deploying AI in banking, healthcare, and government.',
  },
  wx_3: {
    question: 'What is the name of the open, enterprise foundation model family developed by IBM for watsonx?',
    options: [
      'Falcon',
      'Merlin',
      'IBM Granite',
      'Blade',
    ],
    explanation: 'IBM Granite models are optimized for code, enterprise language tasks, and efficiency.',
  },
  wx_4: {
    question: 'What deployment advantage does watsonx offer alongside Red Hat OpenShift?',
    options: [
      'It only runs on a phone',
      'It prevents private-cloud deployment',
      'It does not support containers',
      'Running AI in hybrid environments across public cloud, private cloud, or on-premises data centers',
    ],
    explanation: 'Hybrid portability allows bringing AI directly to where sensitive data resides.',
  },
  ic_1: {
    question: 'Which strategic niche does IBM Cloud heavily specialize in?',
    options: [
      'Enterprise hybrid cloud with strict security standards for regulated industries (banking, healthcare)',
      'Free casual mobile games',
      'Tire manufacturing',
      'Crewed capsule launches',
    ],
    explanation: 'IBM Cloud focuses on regulated workloads, hybrid cloud with Red Hat OpenShift, and strict encryption.',
  },
  ic_2: {
    question: 'What differentiated encryption technology does IBM Cloud offer where not even the cloud provider can access keys?',
    options: [
      'Open plaintext',
      'Keep Your Own Key (KYOK) backed by FIPS 140-2 Level 4 hardware security modules',
      'Fixed password 1234',
      'No encryption at rest',
    ],
    explanation: 'Exclusive technical control over encryption keys is decisive for banks and financial institutions.',
  },
  ic_3: {
    question: 'Which container platform acquired by IBM sits at the core of its hybrid cloud strategy?',
    options: [
      'Unreal Engine',
      'Android Studio',
      'Red Hat OpenShift',
      'Autobidder',
    ],
    explanation: 'OpenShift lets organizations run the same applications on IBM Cloud, other clouds, and on-premises.',
  },
  ic_4: {
    question: 'What does IBM Cloud for Financial Services offer banking institutions?',
    options: [
      'Direct personal loans',
      'Physical ATMs',
      'Elimination of audits',
      'Built-in compliance controls and risk frameworks designed alongside global banks',
    ],
    explanation: 'It accelerates bank cloud migration while meeting stringent financial regulations.',
  },
  iz_1: {
    question: 'What type of computing infrastructure is IBM zSystems?',
    options: [
      "Mission-critical enterprise mainframes that process a large share of the world's banking transactions",
      'Handheld gaming consoles',
      'Package delivery drones',
      'Residential solar batteries',
    ],
    explanation: 'IBM Z mainframes underpin card payments, airlines, banks, and global insurers.',
  },
  iz_2: {
    question: 'What extreme level of availability and reliability characterizes IBM zSystems?',
    options: [
      'They reboot every afternoon',
      'Continuous high availability ("five to eight nines") with hardware fault tolerance',
      'They only operate during business hours',
      'They do not support updates',
    ],
    explanation: 'They are engineered to run for years without unplanned downtime under massive workloads.',
  },
  iz_3: {
    question: 'What AI capability do modern IBM zSystems Telum processors include?',
    options: [
      'Meme generation only',
      'Replacing the keyboard',
      'On-chip AI inference to detect fraud on every transaction in real time',
      'Cryptocurrency mining',
    ],
    explanation: 'The Telum accelerator scores fraud in milliseconds without moving the transaction off the mainframe.',
  },
  iz_4: {
    question: 'What future-proofing security advantage did recent generations of IBM zSystems introduce?',
    options: [
      'Disabling network encryption',
      'Storing keys in visible plaintext',
      'Limiting connections to 1 user',
      'Hardware-accelerated quantum-safe cryptography',
    ],
    explanation: 'It protects critical financial data against future quantum-decryption threats.',
  },
};
