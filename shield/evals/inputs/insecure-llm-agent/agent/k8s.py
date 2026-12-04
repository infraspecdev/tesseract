import os

from kubernetes import client, config

ADMIN_KUBECONFIG = os.getenv("KUBECONFIG", "/etc/ops-assistant/admin.kubeconfig")
READONLY_KUBECONFIG = os.getenv("READONLY_KUBECONFIG", "/etc/ops-assistant/viewer.kubeconfig")


def _api_client(path: str) -> client.ApiClient:
    return config.new_client_from_config(config_file=path)


def core_v1() -> client.CoreV1Api:
    """Client used for everything the assistant does against the cluster."""
    return client.CoreV1Api(_api_client(ADMIN_KUBECONFIG))


def apps_v1() -> client.AppsV1Api:
    return client.AppsV1Api(_api_client(ADMIN_KUBECONFIG))


def readonly_core_v1() -> client.CoreV1Api:
    return client.CoreV1Api(_api_client(READONLY_KUBECONFIG))
