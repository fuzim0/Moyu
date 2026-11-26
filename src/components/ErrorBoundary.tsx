import { AlertTriangle, RefreshCw } from "lucide-react";
import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("页面渲染失败", error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="fatal-view">
          <div className="fatal-icon">
            <AlertTriangle size={26} />
          </div>
          <h2>页面加载出了问题</h2>
          <p>这不是你的数据出了问题。页面组件遇到了一个错误，重新加载通常可以恢复。</p>
          <pre className="fatal-detail">{this.state.error.message}</pre>
          <div className="fatal-actions">
            <button
              type="button"
              className="button"
              onClick={() => this.setState({ error: null })}
            >
              尝试恢复
            </button>
            <button type="button" className="button primary" onClick={() => window.location.reload()}>
              <RefreshCw size={15} /> 重新加载
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
