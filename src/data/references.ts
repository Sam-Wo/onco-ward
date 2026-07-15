// Verified landmark publications for the Library "Key Papers" station + the per-mechanism card
// footers. Every citation below was cross-checked against the PubMed record (DOI → PMID → structured
// bibliographic summary) - do NOT edit a field without re-verifying it against PubMed. Topic keys map
// to campaign cases / mechanisms (see TOPIC_META for grouping + labels).

export interface Citation {
  authors: string
  title: string
  journal: string
  year: number
  volume: string
  pages: string
  doi: string
  pmid: string
  note: string // one-sentence, general-audience: why this paper matters
}

// Ordered most-pivotal first within each topic.
export const REFERENCES: Record<string, Citation[]> = {
  trastuzumab_adcc: [
    { authors: 'Slamon DJ et al.', title: 'Use of chemotherapy plus a monoclonal antibody against HER2 for metastatic breast cancer that overexpresses HER2', journal: 'N Engl J Med', year: 2001, volume: '344', pages: '783-792', doi: '10.1056/NEJM200103153441101', pmid: '11248153', note: 'First trial to show that adding the anti-HER2 antibody trastuzumab to chemotherapy prolongs survival in HER2-positive metastatic breast cancer.' },
    { authors: 'Romond EH et al.', title: 'Trastuzumab plus adjuvant chemotherapy for operable HER2-positive breast cancer', journal: 'N Engl J Med', year: 2005, volume: '353', pages: '1673-1684', doi: '10.1056/NEJMoa052122', pmid: '16236738', note: 'Landmark adjuvant trial (NSABP B-31/NCCTG N9831) showing trastuzumab after surgery sharply reduces recurrence in early HER2-positive breast cancer.' },
  ],
  adc_tdxd: [
    { authors: 'Cortés J et al.', title: 'Trastuzumab Deruxtecan versus Trastuzumab Emtansine for Breast Cancer', journal: 'N Engl J Med', year: 2022, volume: '386', pages: '1143-1154', doi: '10.1056/NEJMoa2115022', pmid: '35320644', note: 'DESTINY-Breast03 showed the HER2 antibody-drug conjugate T-DXd dramatically outperforms the prior standard (T-DM1) in pretreated HER2-positive disease.' },
    { authors: 'Modi S et al.', title: 'Trastuzumab Deruxtecan in Previously Treated HER2-Low Advanced Breast Cancer', journal: 'N Engl J Med', year: 2022, volume: '387', pages: '9-20', doi: '10.1056/NEJMoa2203690', pmid: '35665782', note: 'DESTINY-Breast04 created the "HER2-low" category by showing T-DXd benefits tumors with only low HER2 expression.' },
    { authors: 'Modi S et al.', title: 'Trastuzumab Deruxtecan in Previously Treated HER2-Positive Breast Cancer', journal: 'N Engl J Med', year: 2020, volume: '382', pages: '610-621', doi: '10.1056/NEJMoa1914510', pmid: '31825192', note: 'DESTINY-Breast01, the first pivotal T-DXd trial, showed high durable responses in heavily pretreated HER2-positive breast cancer.' },
  ],
  cart_cd19: [
    { authors: 'Maude SL et al.', title: 'Tisagenlecleucel in Children and Young Adults with B-Cell Lymphoblastic Leukemia', journal: 'N Engl J Med', year: 2018, volume: '378', pages: '439-448', doi: '10.1056/NEJMoa1709866', pmid: '29385370', note: 'Pivotal global ELIANA trial that led to approval of tisagenlecleucel, the first CAR-T therapy, for relapsed/refractory B-cell ALL.' },
    { authors: 'Maude SL et al.', title: 'Chimeric antigen receptor T cells for sustained remissions in leukemia', journal: 'N Engl J Med', year: 2014, volume: '371', pages: '1507-1517', doi: '10.1056/NEJMoa1407222', pmid: '25317870', note: 'Foundational CTL019 report showing CD19-directed CAR-T cells produce high complete-remission rates in relapsed/refractory ALL.' },
  ],
  bite_blinatumomab: [
    { authors: 'Kantarjian H et al.', title: 'Blinatumomab versus Chemotherapy for Advanced Acute Lymphoblastic Leukemia', journal: 'N Engl J Med', year: 2017, volume: '376', pages: '836-847', doi: '10.1056/NEJMoa1609783', pmid: '28249141', note: 'Randomized TOWER trial showing the CD19×CD3 bispecific antibody blinatumomab roughly doubles survival vs chemotherapy in relapsed/refractory B-ALL.' },
  ],
  checkpoint_melanoma: [
    { authors: 'Hodi FS et al.', title: 'Improved survival with ipilimumab in patients with metastatic melanoma', journal: 'N Engl J Med', year: 2010, volume: '363', pages: '711-723', doi: '10.1056/NEJMoa1003466', pmid: '20525992', note: 'First trial to show any treatment (the checkpoint inhibitor ipilimumab) prolongs overall survival in advanced melanoma, opening the immunotherapy era.' },
    { authors: 'Larkin J et al.', title: 'Combined Nivolumab and Ipilimumab or Monotherapy in Untreated Melanoma', journal: 'N Engl J Med', year: 2015, volume: '373', pages: '23-34', doi: '10.1056/NEJMoa1504030', pmid: '26027431', note: 'CheckMate 067 established combination checkpoint blockade (nivolumab + ipilimumab) as a highly effective first-line melanoma regimen.' },
  ],
  chemo_crc: [
    { authors: 'de Gramont A et al.', title: 'Leucovorin and fluorouracil with or without oxaliplatin as first-line treatment in advanced colorectal cancer', journal: 'J Clin Oncol', year: 2000, volume: '18', pages: '2938-2947', doi: '10.1200/JCO.2000.18.16.2938', pmid: '10944126', note: 'Defined the FOLFOX regimen by showing oxaliplatin added to infusional 5-FU/leucovorin improves outcomes in advanced colorectal cancer.' },
    { authors: 'André T et al.', title: 'Oxaliplatin, fluorouracil, and leucovorin as adjuvant treatment for colon cancer', journal: 'N Engl J Med', year: 2004, volume: '350', pages: '2343-2351', doi: '10.1056/NEJMoa032709', pmid: '15175436', note: 'MOSAIC trial showing adjuvant FOLFOX after surgery improves cure rates in stage III colon cancer.' },
  ],
  rlt_dotatate: [
    { authors: 'Strosberg J et al.', title: 'Phase 3 Trial of 177Lu-Dotatate for Midgut Neuroendocrine Tumors', journal: 'N Engl J Med', year: 2017, volume: '376', pages: '125-135', doi: '10.1056/NEJMoa1607427', pmid: '28076709', note: 'Pivotal NETTER-1 trial showing the radiolabeled peptide Lu-177-DOTATATE markedly improves progression-free survival in advanced midgut neuroendocrine tumors.' },
  ],
  surgery_sarcoma: [
    { authors: 'Rosenberg SA et al.', title: 'The treatment of soft-tissue sarcomas of the extremities: prospective randomized evaluations of (1) limb-sparing surgery plus radiation therapy compared with amputation and (2) the role of adjuvant chemotherapy', journal: 'Ann Surg', year: 1982, volume: '196', pages: '305-315', doi: '10.1097/00000658-198209000-00009', pmid: '7114936', note: 'Randomized trial showing limb-sparing surgery plus radiation matches amputation for survival, establishing limb preservation as the standard in extremity sarcoma.' },
    { authors: 'Yang JC et al.', title: 'Randomized prospective study of the benefit of adjuvant radiation therapy in the treatment of soft tissue sarcomas of the extremity', journal: 'J Clin Oncol', year: 1998, volume: '16', pages: '197-203', doi: '10.1200/JCO.1998.16.1.197', pmid: '9440743', note: 'Randomized trial showing adjuvant radiation after limb-sparing surgery substantially reduces local recurrence in extremity soft-tissue sarcoma.' },
  ],
  radiation_pancreas: [
    { authors: 'Hammel P et al.', title: 'Effect of Chemoradiotherapy vs Chemotherapy on Survival in Patients With Locally Advanced Pancreatic Cancer Controlled After 4 Months of Gemcitabine With or Without Erlotinib: The LAP07 Randomized Clinical Trial', journal: 'JAMA', year: 2016, volume: '315', pages: '1844-1853', doi: '10.1001/jama.2016.4324', pmid: '27139057', note: 'Large randomized LAP07 trial: chemoradiation did not improve overall survival over chemotherapy alone in locally advanced pancreatic cancer, but improved local control.' },
  ],
  tki_cml: [
    { authors: "O'Brien SG et al.", title: 'Imatinib compared with interferon and low-dose cytarabine for newly diagnosed chronic-phase chronic myeloid leukemia', journal: 'N Engl J Med', year: 2003, volume: '348', pages: '994-1004', doi: '10.1056/NEJMoa022457', pmid: '12637609', note: 'Landmark IRIS trial showing the BCR-ABL inhibitor imatinib is far superior to prior therapy, turning CML into a manageable chronic disease.' },
    { authors: 'Cortes JE et al.', title: 'A phase 2 trial of ponatinib in Philadelphia chromosome-positive leukemias', journal: 'N Engl J Med', year: 2013, volume: '369', pages: '1783-1796', doi: '10.1056/NEJMoa1306494', pmid: '24180494', note: 'PACE trial establishing ponatinib against resistant CML and Ph+ ALL, including disease carrying the T315I mutation that defeats earlier TKIs.' },
    { authors: 'Réa D et al.', title: 'A phase 3, open-label, randomized study of asciminib, a STAMP inhibitor, vs bosutinib in CML after 2 or more prior TKIs', journal: 'Blood', year: 2021, volume: '138', pages: '2031-2041', doi: '10.1182/blood.2020009984', pmid: '34407542', note: 'ASCEMBL, the first randomized trial of asciminib (a first-in-class allosteric BCR-ABL inhibitor), showed superiority over bosutinib in heavily pretreated CML.' },
  ],
}

// Grouping + display labels for the "Key Papers" station (one section per campaign case). `topics`
// lists which REFERENCES keys belong under each case; `card` is the LibraryRoom codex-card id whose
// footer should surface the top paper(s).
export const REF_SECTIONS: Array<{ caseId: string; label: string; topics: string[] }> = [
  { caseId: 'her2_breast', label: 'HER2+ breast - antibody & ADC', topics: ['trastuzumab_adcc', 'adc_tdxd'] },
  { caseId: 'bcell_all', label: 'B-ALL - CAR-T & BiTE', topics: ['cart_cd19', 'bite_blinatumomab'] },
  { caseId: 'melanoma_checkpoint', label: 'Melanoma - checkpoint blockade', topics: ['checkpoint_melanoma'] },
  { caseId: 'crc_hcc', label: 'Colorectal - cytotoxic chemotherapy', topics: ['chemo_crc'] },
  { caseId: 'nen_sstr', label: 'Neuroendocrine - radioligand therapy', topics: ['rlt_dotatate'] },
  { caseId: 'sarcoma_surgery', label: 'Sarcoma - surgery & adjuvant RT', topics: ['surgery_sarcoma'] },
  { caseId: 'pancreatic_rt', label: 'Pancreatic - radiotherapy', topics: ['radiation_pancreas'] },
  { caseId: 'cml_tki', label: 'CML - tyrosine-kinase inhibitors', topics: ['tki_cml'] },
]
