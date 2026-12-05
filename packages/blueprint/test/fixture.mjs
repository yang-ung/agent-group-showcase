// A small, company-neutral blueprint. It is a format fixture, not a company
// design: real blueprints come from the CEO's planning run.
export function fixture() {
  return {
    version: 1,
    companyKey: 'sample',
    purpose: { goal: '하나의 주제를 조사해 원본 문서와 요약본을 만든다', audience: '시험 독자', successCriteria: ['요약본이 원본에서 파생된다'], evidenceCaptureIds: [] },
    employees: [
      { key: 'ceo', title: '대표', roleClass: 'ceo', nativeRole: 'ceo', templateId: null, mode: 'research', capabilities: ['web_search'], skills: [{ key: 'topic-selection', body: '주제를 고르는 기준' }] },
      { key: 'researcher', title: '리서처', roleClass: 'staff', nativeRole: 'researcher', templateId: 'standard', mode: 'research', capabilities: ['web_search'], skills: [] },
      { key: 'writer', title: '작가', roleClass: 'staff', nativeRole: 'general', templateId: 'standard', mode: 'development', capabilities: ['workspace_read', 'workspace_write'], skills: [{ key: 'writing', body: '마스터 원고 작성 규칙' }] },
      { key: 'reviewer', title: '검수자', roleClass: 'staff', nativeRole: 'qa', templateId: 'standard', mode: 'test', capabilities: [], skills: [] },
    ],
    artifacts: [
      { path: 'topics/{topic}/master.md', format: 'markdown', description: '원본 문서', producedBy: 'writer', derivedFrom: [] },
      { path: 'topics/{topic}/summary.md', format: 'markdown', description: '요약본', producedBy: 'writer', derivedFrom: ['topics/{topic}/master.md'] },
    ],
    workflow: [
      { id: 'research', employee: 'researcher', dependsOn: [], produces: [] },
      { id: 'write-master', employee: 'writer', dependsOn: ['research'], produces: ['topics/{topic}/master.md'] },
      { id: 'write-summary', employee: 'writer', dependsOn: ['write-master'], produces: ['topics/{topic}/summary.md'] },
      { id: 'review', employee: 'reviewer', dependsOn: ['write-summary'], produces: [] },
    ],
    review: {
      automatic: [
        { id: 'master-format', kind: 'format', artifact: 'topics/{topic}/master.md' },
        { id: 'master-evidence', kind: 'evidence_links', artifact: 'topics/{topic}/master.md' },
        { id: 'summary-derived', kind: 'derivation', artifact: 'topics/{topic}/summary.md' },
      ],
      human: ['요약이 원본의 핵심을 왜곡하지 않는다'],
    },
    missingCapabilities: [{ name: 'image_generation', reason: '대표 이미지 제작', neededBy: ['writer'] }],
  };
}
