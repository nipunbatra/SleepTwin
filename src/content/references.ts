/** `read` records how the source was checked while building this app: full page, excerpt or abstract, or bibliographic record only. */
export interface Ref { id: string; text: string; url?: string; read: 'page' | 'excerpt' | 'record' }
export const REFS: Ref[] = [
  { id: 'nhlbi-breath', text: 'NHLBI, NIH. How Your Body Controls Breathing.', url: 'https://www.nhlbi.nih.gov/health/lungs/body-controls-breathing', read: 'page' },
  { id: 'nhlbi-causes', text: 'NHLBI, NIH. Sleep Apnea: Causes and Risk Factors.', url: 'https://www.nhlbi.nih.gov/health/sleep-apnea/causes', read: 'page' },
  { id: 'statpearls', text: 'Sleep Study. StatPearls, NCBI Bookshelf NBK563147.', url: 'https://www.ncbi.nlm.nih.gov/books/NBK563147/', read: 'page' },
  { id: 'aasm3', text: 'American Academy of Sleep Medicine. The AASM Manual for the Scoring of Sleep and Associated Events, Version 3. February 2023.', url: 'https://aasm.org/wp-content/uploads/2023/02/Summary-of-Updates-v3.pdf', read: 'excerpt' },
  { id: 'berry2012', text: 'Berry RB, et al. Rules for scoring respiratory events in sleep: update of the 2007 AASM manual. J Clin Sleep Med 2012;8(5):597-619.', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC3459210/', read: 'excerpt' },
  { id: 'javaheri', text: 'Javaheri S, Badr MS. Central sleep apnea: pathophysiologic classification. Sleep 2023;46(3):zsac113.', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9995798/', read: 'page' },
  { id: 'pham', text: 'Pham LV, Schwartz AR. The pathogenesis of obstructive sleep apnea. J Thorac Dis 2015;7(8):1358-1372.', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4561284', read: 'excerpt' },
  { id: 'pcrit', text: 'Kazemeini E, et al. Critical to know Pcrit: a review on pharyngeal critical closing pressure in obstructive sleep apnea. Front Neurol 2022;13:775709.', url: 'https://www.frontiersin.org/articles/10.3389/fneur.2022.775709', read: 'excerpt' },
  { id: 'starling', text: 'The classical Starling resistor model often does not predict inspiratory airflow patterns in the human upper airway. J Appl Physiol 2014;116:1105-1112.', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4035785', read: 'excerpt' },
  { id: 'csrjaha', text: 'Contribution of the lung to the genesis of Cheyne-Stokes respiration in heart failure: plant gain beyond chemoreflex gain and circulation time. J Am Heart Assoc 2019;8(13):e012419.', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6662365', read: 'excerpt' },
  { id: 'loopgain', text: 'Central sleep apnoea and loop gain (review). PMC5161664.', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5161664', read: 'excerpt' },
  { id: 'nasalp', text: 'Validation of nasal pressure for the identification of apneas/hypopneas during sleep. 2002. PMID 12153976.', url: 'https://pubmed.ncbi.nlm.nih.gov/12153976/', read: 'excerpt' },
  { id: 'npth', text: 'Nasal pressure sensor alone versus combined thermal and nasal pressure sensors for scoring. J Clin Sleep Med. PMC3274344.', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC3274344', read: 'excerpt' },
  { id: 'apneasens', text: 'Comparison of apnea detection using oronasal thermal airflow sensor, nasal pressure transducer, respiratory inductance plethysmography and tracheal sound sensor. J Clin Sleep Med 2019;15(2):285-292.', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6374099', read: 'excerpt' },
  { id: 'alves', text: 'Alves R, et al. Thermal cameras for continuous and contactless respiration monitoring. Sensors 2024;24(24):8118.', url: 'https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11679429/', read: 'excerpt' },
  { id: 'cho', text: 'Cho Y, et al. Robust tracking of respiratory rate in high-dynamic range scenes using mobile thermal imaging. Biomed Opt Express 2017;8(10):4480-4503.', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5654794', read: 'excerpt' },
  { id: 'apneaeye', text: 'Shrivastava A, et al. ApneaEye: contactless sleep apnea monitoring by measuring nasal respiration and thoracoabdominal effort using commodity thermal camera. arXiv:2611.39743.', url: 'https://arxiv.org/abs/2611.39743', read: 'page' },
  { id: 'khoo', text: 'Khoo MCK, et al. Factors inducing periodic breathing in humans: a general model. J Appl Physiol 1982;53(3):644-659.', read: 'record' },
  { id: 'severinghaus', text: 'Severinghaus JW. Simple, accurate equations for human blood O2 dissociation computations. J Appl Physiol 1979;46(3):599-602.', read: 'record' },
  { id: 'konno', text: 'Konno K, Mead J. Measurement of the separate volume changes of rib cage and abdomen during breathing. J Appl Physiol 1967;22(3):407-422.', read: 'record' },
  { id: 'mcsharry', text: 'McSharry PE, et al. A dynamical model for generating synthetic electrocardiogram signals. IEEE Trans Biomed Eng 2003;50(3):289-294.', read: 'record' },
  { id: 'bp3d', text: 'Mitsuhashi N, et al. BodyParts3D: 3D structure database for anatomical concepts. Nucleic Acids Res 2009;37:D782-D785.', url: 'https://doi.org/10.1093/nar/gkn613', read: 'record' },
  { id: 'zanat', text: 'Kervyn G, et al. Z-Anatomy, the libre 3D atlas of anatomy. CC BY-SA 4.0.', url: 'https://github.com/Z-Anatomy/Models-of-human-anatomy', read: 'page' },
  { id: 'daniel', text: 'Daniel MM, et al. Pharyngeal dimensions in healthy men and women. Clinics 2007;62(1):5-10.', url: 'https://doi.org/10.1590/S1807-59322007000100002', read: 'excerpt' },
  { id: 'boussuges', text: 'Boussuges A, et al. Diaphragmatic motion studied by M-mode ultrasonography: methods, reproducibility, and normal values. Chest 2009;135(2):391-400.', url: 'https://pubmed.ncbi.nlm.nih.gov/19017880/', read: 'excerpt' },
  { id: 'tidal', text: 'Physiology, Tidal Volume. StatPearls, NCBI Bookshelf NBK482502.', url: 'https://www.ncbi.nlm.nih.gov/books/NBK482502/', read: 'excerpt' },
  { id: 'csrsp', text: 'Cheyne-Stokes Respirations. StatPearls, NCBI Bookshelf NBK448165.', url: 'https://www.ncbi.nlm.nih.gov/books/NBK448165', read: 'excerpt' },
];
export const refNo = (id: string) => REFS.findIndex(r => r.id === id) + 1;
export const cite = (...ids: string[]) => `<span class="cite">${ids.map(i => `<a href="#method" data-ref="${i}">${refNo(i)}</a>`).join(', ')}</span>`;
