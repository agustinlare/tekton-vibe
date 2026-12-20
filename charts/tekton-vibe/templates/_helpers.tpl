{{/*
Expand the name of the chart.
*/}}
{{- define "tekton-vibe.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{/*
Create a default fully qualified app name.
*/}}
{{- define "tekton-vibe.fullname" -}}
{{- if .Values.fullnameOverride -}}
{{- .Values.fullnameOverride | trunc 63 | trimSuffix "-" -}}
{{- else -}}
{{- $name := default .Chart.Name .Values.nameOverride -}}
{{- if contains $name .Release.Name -}}
{{- .Release.Name | trunc 63 | trimSuffix "-" -}}
{{- else -}}
{{- printf "%s-%s" .Release.Name $name | trunc 63 | trimSuffix "-" -}}
{{- end -}}
{{- end -}}
{{- end -}}

{{/*
Create chart name and version as used by the chart label.
*/}}
{{- define "tekton-vibe.chart" -}}
{{- printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{/*
Common labels.
*/}}
{{- define "tekton-vibe.labels" -}}
helm.sh/chart: {{ include "tekton-vibe.chart" . }}
{{ include "tekton-vibe.selectorLabels" . }}
{{- if .Chart.AppVersion }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
{{- end }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
app.kubernetes.io/part-of: tekton-pipelines
{{- end -}}

{{/*
Selector labels.
*/}}
{{- define "tekton-vibe.selectorLabels" -}}
app.kubernetes.io/name: {{ include "tekton-vibe.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end -}}

{{/*
ServiceAccount name.
*/}}
{{- define "tekton-vibe.serviceAccountName" -}}
{{- if .Values.serviceAccount.create -}}
{{- default (include "tekton-vibe.fullname" .) .Values.serviceAccount.name -}}
{{- else -}}
{{- default "default" .Values.serviceAccount.name -}}
{{- end -}}
{{- end -}}

{{/*
Resolve whether target platform is OpenShift.
Returns "true" (truthy) for OpenShift, empty string (falsy) for Kubernetes.
*/}}
{{- define "tekton-vibe.isOpenShift" -}}
{{- $platform := default "auto" .Values.platform | lower -}}
{{- if eq $platform "openshift" -}}
true
{{- else if eq $platform "kubernetes" -}}
{{- else if eq $platform "auto" -}}
{{- if .Capabilities.APIVersions.Has "route.openshift.io/v1" -}}
true
{{- end -}}
{{- else -}}
{{- fail (printf "Invalid platform %q: must be one of auto, kubernetes, openshift" .Values.platform) -}}
{{- end -}}
{{- end -}}

{{/*
Resolve whether OpenShift Route should be rendered.
Returns "true" (truthy) when Route is enabled, empty string otherwise.
*/}}
{{- define "tekton-vibe.routeEnabled" -}}
{{- $enabled := toString .Values.openshift.route.enabled | lower -}}
{{- if eq $enabled "true" -}}
true
{{- else if eq $enabled "false" -}}
{{- else if eq $enabled "auto" -}}
{{- if include "tekton-vibe.isOpenShift" . -}}
true
{{- end -}}
{{- else -}}
{{- fail (printf "Invalid openshift.route.enabled %q: must be auto, true, or false" (toString .Values.openshift.route.enabled)) -}}
{{- end -}}
{{- end -}}

{{/*
Render platform-compatible podSecurityContext.
On OpenShift, strips runAsUser/runAsGroup/fsGroup so restricted-v2 SCC assigns UID/GID.
*/}}
{{- define "tekton-vibe.podSecurityContext" -}}
{{- $psc := deepCopy (default dict .Values.podSecurityContext) -}}
{{- if include "tekton-vibe.isOpenShift" . -}}
{{- $psc = omit $psc "runAsUser" "runAsGroup" "fsGroup" -}}
{{- end -}}
{{- if $psc -}}
{{- toYaml $psc -}}
{{- end -}}
{{- end -}}

{{/*
Validate and return RBAC scope ("cluster" or "namespace").
*/}}
{{- define "tekton-vibe.rbacScope" -}}
{{- $scope := default "cluster" .Values.rbac.scope | lower -}}
{{- if or (eq $scope "cluster") (eq $scope "namespace") -}}
{{- $scope -}}
{{- else -}}
{{- fail (printf "Invalid rbac.scope %q: must be cluster or namespace" .Values.rbac.scope) -}}
{{- end -}}
{{- end -}}

