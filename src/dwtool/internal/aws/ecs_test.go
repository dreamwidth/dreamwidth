package aws

import (
	"os"
	"path/filepath"
	"testing"

	"dreamwidth.org/dwtool/internal/config"
)

// A worker with its own image must only ever be offered digests of that
// image; deploying a shared worker image digest to it would break it.
func TestClassifyServiceWorkerImage(t *testing.T) {
	path := filepath.Join(t.TempDir(), "workers.json")
	json := `{"workers": {
		"css-cleaner": {"category": "service", "image": "ghcr.io/dreamwidth/dw-css-cleaner", "port": 8190},
		"birthday-notify": {"category": "scheduled"}
	}}`
	if err := os.WriteFile(path, []byte(json), 0o600); err != nil {
		t.Fatal(err)
	}
	if _, err := config.LoadWorkers(path); err != nil {
		t.Fatal(err)
	}

	_, workflow, workflowSvc, imageBase, targets := classifyService("worker-css-cleaner-service")
	if workflow != config.WorkflowWorker22 || workflowSvc != "css-cleaner" || imageBase != "ghcr.io/dreamwidth/dw-css-cleaner" {
		t.Errorf("css-cleaner: got workflow %q, service %q, image %q", workflow, workflowSvc, imageBase)
	}
	if len(targets) != 1 || targets[0].ImageBase != "ghcr.io/dreamwidth/dw-css-cleaner" || targets[0].WorkflowSvc != "css-cleaner" {
		t.Errorf("css-cleaner: got targets %+v, want only its own image", targets)
	}

	_, _, _, _, targets = classifyService("worker-birthday-notify-service")
	if len(targets) != 2 || targets[0].ImageBase != config.ImageBaseWorker || targets[1].ImageBase != config.ImageBaseWorker22 {
		t.Errorf("birthday-notify: got targets %+v, want the worker and worker22 images", targets)
	}
}
