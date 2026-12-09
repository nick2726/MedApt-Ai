import logging
import os
import threading
import time

from .model_registry import get_active_model_spec, verify_model_checksum

logger = logging.getLogger(__name__)


class ModelLoader:
    _instance = None
    _instance_lock = threading.Lock()

    def __init__(self):
        self._model = None
        self._model_lock = threading.RLock()
        self._checksum_info = None
        self._load_time_ms = None

    @classmethod
    def get_instance(cls):
        if cls._instance is None:
            with cls._instance_lock:
                if cls._instance is None:
                    cls._instance = ModelLoader()
        return cls._instance

    def get_model_path(self):
        return os.path.join(os.path.dirname(__file__), 'pneumonia_model.keras')

    def verify_artifact(self):
        with self._model_lock:
            self._checksum_info = verify_model_checksum(self.get_model_path())
            return dict(self._checksum_info)

    def load_model(self):
        """Load and checksum-verify the bundled Keras model once (thread-safe)."""
        if self._model is not None:
            return self._model
        with self._model_lock:
            if self._model is None:
                import tensorflow as tf

                model_path = self.get_model_path()
                start = time.perf_counter()
                checksum_info = verify_model_checksum(model_path)
                logger.info('Loading verified model artifact %s', checksum_info['versionTag'])
                model = tf.keras.models.load_model(model_path)
                # Warm up the graph once with a zero tensor so concurrent first requests
                # do not race on Keras 3 symbolic/eager initialization.
                spec = get_active_model_spec()
                h, w = spec.input_size
                dummy = tf.zeros((1, h, w, spec.input_channels), dtype=tf.float32)
                model(dummy, training=False)
                self._checksum_info = checksum_info
                self._load_time_ms = round((time.perf_counter() - start) * 1000, 2)
                self._model = model
                logger.info('Model loaded and warmed up in %.2f ms', self._load_time_ms)
        return self._model

    def get_model(self):
        """Get the cached, checksum-verified loaded model."""
        return self.load_model()

    def unload(self):
        """Clear cached model state (primarily for tests)."""
        with self._model_lock:
            self._model = None
            self._checksum_info = None
            self._load_time_ms = None

    def get_model_version(self):
        """Return the SHA-256 artifact fingerprint."""
        try:
            if self._checksum_info is None:
                self._checksum_info = verify_model_checksum(self.get_model_path(), expected_sha256='skip')
            return self._checksum_info['versionTag']
        except OSError:
            return 'unspecified'

    def get_metadata(self):
        spec = get_active_model_spec()
        try:
            checksum = self._checksum_info or verify_model_checksum(self.get_model_path(), expected_sha256='skip')
        except Exception:
            checksum = {'verified': False, 'sha256': None, 'versionTag': 'unspecified', 'sizeBytes': 0}
        return {
            **spec.to_dict(),
            'checksum': checksum,
            'isLoaded': self._model is not None,
            'loadLatencyMs': self._load_time_ms,
        }
