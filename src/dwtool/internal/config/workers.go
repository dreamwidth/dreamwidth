package config

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
)

// WorkerDef represents a single worker definition from workers.json.
type WorkerDef struct {
	CPU       int    `json:"cpu"`
	Memory    int    `json:"memory"`
	Category  string `json:"category"`
	Spot      bool   `json:"spot"`
	MinCount  int    `json:"min_count"`
	MaxCount  int    `json:"max_count"`
	TargetCPU int    `json:"target_cpu"`

	// Image, when set, is the GHCR image base this worker runs instead of the
	// shared worker image; its deploys take a digest of this image. Port is
	// the TCP port it serves on (only with Image).
	Image string `json:"image"`
	Port  int    `json:"port"`
}

// WorkersConfig is the top-level structure of workers.json.
type WorkersConfig struct {
	Workers map[string]WorkerDef `json:"workers"`
}

// CategoryOrder defines the display order for worker categories.
var CategoryOrder = []string{
	"email",
	"esn",
	"importer",
	"misc",
	"scheduled",
	"search",
	"service",
	"sqs",
	"syndication",
}

// loaded is the workers.json most recently read by LoadWorkers, so code that
// only knows a service name can find a worker's own image.
var loaded *WorkersConfig

// WorkerImage returns the image base a worker runs when workers.json gives it
// its own image, or "" for workers on the shared worker image (and when
// workers.json hasn't been loaded).
func WorkerImage(name string) string {
	if loaded == nil {
		return ""
	}
	return loaded.Workers[name].Image
}

// LoadWorkers loads and parses the workers.json file.
// It uses the explicit path if given, otherwise $LJHOME/config/workers.json.
func LoadWorkers(explicitPath string) (*WorkersConfig, error) {
	path := explicitPath
	if path == "" {
		ljhome := os.Getenv("LJHOME")
		if ljhome == "" {
			return nil, fmt.Errorf("LJHOME not set and no --workers-json provided")
		}
		path = filepath.Join(ljhome, "config", "workers.json")
	}

	data, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("reading %s: %w", path, err)
	}

	var cfg WorkersConfig
	if err := json.Unmarshal(data, &cfg); err != nil {
		return nil, fmt.Errorf("parsing %s: %w", path, err)
	}
	loaded = &cfg
	return &cfg, nil
}

// WorkersByCategory returns worker names grouped by category, sorted.
func (c *WorkersConfig) WorkersByCategory() map[string][]string {
	if c == nil {
		return nil
	}
	result := make(map[string][]string)
	for name, def := range c.Workers {
		result[def.Category] = append(result[def.Category], name)
	}
	for cat := range result {
		sort.Strings(result[cat])
	}
	return result
}
