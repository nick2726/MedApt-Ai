"""Configuration and safe status reporting for optional RAG/MCP integrations."""

from dataclasses import dataclass
import os
from typing import Mapping


VALID_AUDIT_MODES = frozenset({'minimal', 'standard'})


def _env(environment: Mapping[str, str], name: str, default: str = '') -> str:
    return str(environment.get(name, default)).strip()


def _bool(environment: Mapping[str, str], name: str, default: bool = False, invalid: list[str] | None = None) -> bool:
    value = _env(environment, name, 'true' if default else 'false').lower()
    if value in {'1', 'true', 'yes', 'on'}:
        return True
    if value in {'0', 'false', 'no', 'off', ''}:
        return False
    if invalid is not None:
        invalid.append(name)
    return False


def _int(environment: Mapping[str, str], name: str, default: int, invalid: list[str]) -> int:
    value = _env(environment, name, str(default))
    try:
        return int(value)
    except (TypeError, ValueError):
        invalid.append(name)
        return default


def _float(environment: Mapping[str, str], name: str, default: float, invalid: list[str]) -> float:
    value = _env(environment, name, str(default))
    try:
        return float(value)
    except (TypeError, ValueError):
        invalid.append(name)
        return default


def _origins(environment: Mapping[str, str]) -> tuple[str, ...]:
    value = _env(environment, 'INTEGRATION_ALLOWED_ORIGINS')
    if not value:
        value = _env(environment, 'CORS_ALLOWED_ORIGINS')
    return tuple(origin for origin in (item.strip() for item in value.split(',')) if origin)


@dataclass(frozen=True)
class IntegrationConfig:
    """Environment-derived integration settings with no secret values in status output."""

    rag_enabled: bool
    rag_llm_provider: str
    rag_llm_model: str
    rag_embedding_provider: str
    rag_embedding_model: str
    rag_corpus_id: str
    rag_corpus_version: str
    rag_vector_store_url: str
    rag_max_retrieved_chunks: int
    rag_min_retrieval_score: float
    rag_max_generated_tokens: int
    rag_request_timeout_seconds: int
    mcp_enabled: bool
    mcp_server_url: str
    mcp_shared_secret: str
    mcp_request_timeout_seconds: int
    allowed_origins: tuple[str, ...]
    audit_mode: str
    invalid_fields: tuple[str, ...] = ()

    @classmethod
    def from_environment(cls, environment: Mapping[str, str] | None = None) -> 'IntegrationConfig':
        values = environment if environment is not None else os.environ
        invalid: list[str] = []
        return cls(
            rag_enabled=_bool(values, 'RAG_ENABLED', invalid=invalid),
            rag_llm_provider=_env(values, 'RAG_LLM_PROVIDER'),
            rag_llm_model=_env(values, 'RAG_LLM_MODEL'),
            rag_embedding_provider=_env(values, 'RAG_EMBEDDING_PROVIDER'),
            rag_embedding_model=_env(values, 'RAG_EMBEDDING_MODEL'),
            rag_corpus_id=_env(values, 'RAG_CORPUS_ID'),
            rag_corpus_version=_env(values, 'RAG_CORPUS_VERSION'),
            rag_vector_store_url=_env(values, 'RAG_VECTOR_STORE_URL'),
            rag_max_retrieved_chunks=_int(values, 'RAG_MAX_RETRIEVED_CHUNKS', 5, invalid),
            rag_min_retrieval_score=_float(values, 'RAG_MIN_RETRIEVAL_SCORE', 0.65, invalid),
            rag_max_generated_tokens=_int(values, 'RAG_MAX_GENERATED_TOKENS', 800, invalid),
            rag_request_timeout_seconds=_int(values, 'RAG_REQUEST_TIMEOUT_SECONDS', 20, invalid),
            mcp_enabled=_bool(values, 'MCP_ENABLED', invalid=invalid),
            mcp_server_url=_env(values, 'MCP_SERVER_URL'),
            mcp_shared_secret=_env(values, 'MCP_SHARED_SECRET'),
            mcp_request_timeout_seconds=_int(values, 'MCP_REQUEST_TIMEOUT_SECONDS', 10, invalid),
            allowed_origins=_origins(values),
            audit_mode=_env(values, 'INTEGRATION_AUDIT_MODE', 'minimal').lower(),
            invalid_fields=tuple(invalid),
        )

    def _numeric_errors(self) -> list[str]:
        errors = list(self.invalid_fields)
        if not 1 <= self.rag_max_retrieved_chunks <= 20:
            errors.append('RAG_MAX_RETRIEVED_CHUNKS')
        if not 0 <= self.rag_min_retrieval_score <= 1:
            errors.append('RAG_MIN_RETRIEVAL_SCORE')
        if not 1 <= self.rag_max_generated_tokens <= 8192:
            errors.append('RAG_MAX_GENERATED_TOKENS')
        if not 1 <= self.rag_request_timeout_seconds <= 120:
            errors.append('RAG_REQUEST_TIMEOUT_SECONDS')
        if not 1 <= self.mcp_request_timeout_seconds <= 60:
            errors.append('MCP_REQUEST_TIMEOUT_SECONDS')
        if self.audit_mode not in VALID_AUDIT_MODES:
            errors.append('INTEGRATION_AUDIT_MODE')
        return list(dict.fromkeys(errors))

    def _component_status(self, enabled: bool, required: dict[str, bool], numeric_errors: list[str], prefix: str) -> tuple[str, list[str]]:
        if not enabled:
            return 'disabled', []
        missing = [name for name, present in required.items() if not present]
        component_errors = [name for name in numeric_errors if name.startswith(prefix)]
        if component_errors:
            return 'misconfigured', component_errors
        if missing:
            return 'unavailable', missing
        return 'configured', []

    def public_status(self) -> dict[str, object]:
        """Return safe diagnostics; secrets and connection values are never returned."""
        numeric_errors = self._numeric_errors()
        rag_status, rag_issues = self._component_status(
            self.rag_enabled,
            {
                'RAG_LLM_PROVIDER': bool(self.rag_llm_provider),
                'RAG_LLM_MODEL': bool(self.rag_llm_model),
                'RAG_EMBEDDING_PROVIDER': bool(self.rag_embedding_provider),
                'RAG_EMBEDDING_MODEL': bool(self.rag_embedding_model),
                'RAG_CORPUS_ID': bool(self.rag_corpus_id),
                'RAG_CORPUS_VERSION': bool(self.rag_corpus_version),
                'RAG_VECTOR_STORE_URL': bool(self.rag_vector_store_url),
            },
            numeric_errors,
            'RAG_',
        )
        mcp_status, mcp_issues = self._component_status(
            self.mcp_enabled,
            {
                'MCP_SERVER_URL': bool(self.mcp_server_url),
                'MCP_SHARED_SECRET': bool(self.mcp_shared_secret),
            },
            numeric_errors,
            'MCP_',
        )
        audit_status = 'misconfigured' if 'INTEGRATION_AUDIT_MODE' in numeric_errors else 'configured'
        return {
            'rag': {
                'enabled': self.rag_enabled,
                'status': rag_status,
                'issues': rag_issues,
                'providerConfigured': bool(self.rag_llm_provider),
                'modelConfigured': bool(self.rag_llm_model),
                'embeddingConfigured': bool(self.rag_embedding_provider and self.rag_embedding_model),
                'corpusConfigured': bool(self.rag_corpus_id and self.rag_corpus_version),
                'vectorStoreConfigured': bool(self.rag_vector_store_url),
                'limits': {
                    'maxRetrievedChunks': self.rag_max_retrieved_chunks,
                    'minRetrievalScore': self.rag_min_retrieval_score,
                    'maxGeneratedTokens': self.rag_max_generated_tokens,
                    'requestTimeoutSeconds': self.rag_request_timeout_seconds,
                },
            },
            'mcp': {
                'enabled': self.mcp_enabled,
                'status': mcp_status,
                'issues': mcp_issues,
                'serverConfigured': bool(self.mcp_server_url),
                'credentialsConfigured': bool(self.mcp_shared_secret),
                'requestTimeoutSeconds': self.mcp_request_timeout_seconds,
            },
            'security': {
                'serverSideSecrets': True,
                'allowedOriginsConfigured': bool(self.allowed_origins),
                'auditMode': self.audit_mode,
                'auditStatus': audit_status,
            },
        }
