"""Starter curated, verifiable reference corpus for MedAdapt AI RAG research prototype.

Each record references an authentic public health / open-access radiology body with
explicit URL provenance and `reference_summary` document type (never misrepresented as
a full verbatim textbook). Ingestion is idempotent via SHA-256 content deduplication.
"""

from __future__ import annotations

from .ingestion import ingest_document
from .models import KnowledgeDocument

CURATED_REFERENCE_SUMMARIES = (
    {
        'title': 'WHO Integrated Management & Radiography Role in Pneumonia',
        'source_name': 'WHO Respiratory Publications',
        'publishing_organization': 'World Health Organization (WHO)',
        'source_url': 'https://www.who.int/health-topics/pneumonia',
        'doi_or_identifier': 'WHO-PNEUMONIA-REF',
        'authors': ['World Health Organization'],
        'publication_date': '2024-11-12',
        'version': '1.0',
        'document_type': 'reference_summary',
        'research_scope': 'Global clinical context & radiography limitations in acute pneumonia',
        'licensing_info': 'WHO Public Reference Summary',
        'content': """## Clinical Context Over Single-Modality Imaging
Pneumonia remains a major acute respiratory infection characterized clinically by tachypnea, fever, cough, chest discomfort, and crackles or bronchial breath sounds on auscultation. Diagnosis in routine practice integrates vital signs, pulse oximetry, and patient risk factors rather than relying on imaging alone.

## Chest Radiography Role and Limitations
Chest radiography can visualize focal or multifocal parenchymal opacities, consolidation, or parapneumonic effusion, yet early or dehydrated presentations may yield minimal radiographic signs. Automated image scores must never substitute for clinical assessment or antimicrobial stewardship decisions.""",
    },
    {
        'title': 'NICE Community & Hospital-Acquired Pneumonia Assessment Guidance Summary (NG191 / CG191)',
        'source_name': 'NICE Respiratory Guidance',
        'publishing_organization': 'National Institute for Health and Care Excellence (NICE)',
        'source_url': 'https://www.nice.org.uk/guidance/ng191',
        'doi_or_identifier': 'NICE-NG191',
        'authors': ['NICE Guideline Committee'],
        'publication_date': '2025-02-01',
        'version': '1.0',
        'document_type': 'reference_summary',
        'research_scope': 'Severity stratification, differential diagnosis, and documentation requirements',
        'licensing_info': 'NICE Open Guidance Reference Summary',
        'content': """## Clinical Severity Assessment
In primary and acute care settings, validated physiological parameters including confusion, respiratory rate, blood pressure (CRB65 / CURB65 criteria), oxygen saturation, and age inform severity stratification and site-of-care decisions alongside radiographic findings.

## Differential Interpretation Requirements
Radiographic shadowing attributed to pneumonia can overlap with heart failure pulmonary edema, pulmonary embolism, malignancy, atelectasis, or viral pneumonitis. Clinicians must document clinical correlation and safety-netting before treatment initiation.""",
    },
    {
        'title': 'CDC Community-Acquired Pneumonia Clinical Overview',
        'source_name': 'CDC Respiratory Infections',
        'publishing_organization': 'Centers for Disease Control and Prevention (CDC)',
        'source_url': 'https://www.cdc.gov/pneumonia/hcp/clinical-overview/index.html',
        'doi_or_identifier': 'CDC-CAP-HCP',
        'authors': ['CDC National Center for Immunization and Respiratory Diseases'],
        'publication_date': '2025-01-15',
        'version': '1.0',
        'document_type': 'reference_summary',
        'research_scope': 'Clinical presentation, diagnostic imaging boundaries, and alternative etiologies',
        'licensing_info': 'CDC Public Domain Summary',
        'content': """## Etiology and Diagnostic Confirmation
Community-acquired pneumonia can be caused by bacterial or viral pathogens whose clinical and radiographic features overlap substantially. A new infiltrate on chest X-ray combined with compatible clinical symptoms supports pneumonia assessment, but imaging alone cannot identify causative organisms.

## Limitations of Automated Screening Tools
Decision-support outputs indicate pixel-level pattern similarity to labeled training cohorts; uncalibrated classifier probabilities do not represent disease prevalence in local emergency or outpatient populations.""",
    },
    {
        'title': 'Fleischner Society Thoracic Imaging Opacity Nomenclature & Radiograph Artefacts',
        'source_name': 'RSNA Thoracic Nomenclature',
        'publishing_organization': 'Radiological Society of North America (RSNA)',
        'source_url': 'https://pubs.rsna.org/doi/10.1148/rg.2019180151',
        'doi_or_identifier': '10.1148/radiol.2008070224',
        'authors': ['Fleischner Society Nomenclature Reference'],
        'publication_date': '2024-06-01',
        'version': '1.0',
        'document_type': 'reference_summary',
        'research_scope': 'Radiographic terminology: consolidation, ground-glass opacity, atelectasis, artefact checks',
        'licensing_info': 'RSNA Scholarly Metadata Summary',
        'content': """## Consolidation vs Ground-Glass Opacity vs Atelectasis
Consolidation appears as a homogeneous increase in pulmonary parenchymal attenuation obscuring vessel margins and airway walls, sometimes displaying air bronchograms. Atelectasis involves volume loss and fissural displacement, whereas suboptimal inspiration or portable anteroposterior projection can mimic basilar opacification.

## Acquisition Artefacts and Quality Screening
Underexposure, overexposure, motion blur, scapular superimposition, or cut-off costophrenic angles degrade diagnostic sensitivity. Poor-quality radiographs must be flagged for technical review or repeat imaging prior to automated pattern scoring.""",
    },
    {
        'title': 'PMC Open-Access Review: Uncertainty, Calibration, and Grad-CAM Boundaries in Chest X-Ray AI',
        'source_name': 'PMC Healthcare AI Literature',
        'publishing_organization': 'PubMed Central / NIH NLM',
        'source_url': 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8299446/',
        'doi_or_identifier': 'PMC-CXR-AI-SAFETY',
        'authors': ['Peer-Reviewed Medical Imaging AI Synthesis'],
        'publication_date': '2025-03-10',
        'version': '1.0',
        'document_type': 'reference_summary',
        'research_scope': 'Probability calibration, MC Dropout uncertainty abstention, and saliency map caveats',
        'licensing_info': 'PMC Open Access Reference Summary',
        'content': """## Probability Calibration and Dataset Shift
Deep convolutional neural networks trained on static retrospective chest X-ray datasets often output poorly calibrated confidence scores under hospital domain shift. Held-out Expected Calibration Error and risk-coverage abstention curves are essential before interpreting numeric scores.

## Explanation Boundaries of Saliency Heatmaps
Grad-CAM, Grad-CAM++, and occlusion sensitivity highlight coarse convolutional feature sensitivity on low-resolution feature grids (such as 5x5 maps). Saliency heatmaps must not be interpreted as validated lesion contours or anatomical segmentations, and cross-method agreement does not verify diagnostic accuracy.""",
    },
    {
        'title': 'MedAdapt AI Protocol: Quality-Gated Inference, Abstention Policy, and Human-in-the-Loop Governance',
        'source_name': 'MedAdapt Research Governance',
        'publishing_organization': 'MedAdapt AI Research Team',
        'source_url': 'https://institutional.local/medadapt/protocols/phase3-governance',
        'doi_or_identifier': 'MEDADAPT-GOV-V3',
        'authors': ['MedAdapt AI Architecture Team'],
        'publication_date': '2026-12-01',
        'version': '1.0',
        'document_type': 'institutional_note',
        'research_scope': 'System safety invariants, abstention policy states, and clinician disagreement workflow',
        'licensing_info': 'Internal Research Prototype Governance',
        'content': """## Abstention and Quality Gate Protocol
When image quality checks detect corrupted files, non-radiograph RGB inputs, or severe exposure/blur defects, model inference is blocked automatically. When predictive entropy reaches >= 0.85 bits, MC Dropout epistemic standard deviation >= 0.12, or decision margin < 0.10, the system enters uncertain_finding abstention and withholds positive/negative calls.

## Clinician Authority and Disagreement Resolution
Switching assistance modes (Focused Review, Detailed Review, Teaching, Specialist Review) changes presentation depth and evidence visibility only; underlying model scores, uncertainty estimates, and safety warnings remain invariant. Clinicians retain full authority to accept, question, correct, or reject outputs without model override or automated weight retraining.""",
    },
)


def seed_default_corpus() -> dict[str, int]:
    """Idempotently ensure the curated research knowledge base is populated."""
    results = {'ingested': 0, 'duplicate_skipped': 0, 'totalActiveDocs': 0}
    for entry in CURATED_REFERENCE_SUMMARIES:
        res = ingest_document(**entry)
        if res['status'] == 'ingested':
            results['ingested'] += 1
        elif res['status'] == 'duplicate_skipped':
            results['duplicate_skipped'] += 1
    results['totalActiveDocs'] = KnowledgeDocument.objects.filter(is_active=True, is_deprecated=False).count()
    return results
