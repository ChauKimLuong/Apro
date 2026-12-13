export function ZoomControls({zoom,setZoom}:{zoom:number|'fit';setZoom:(z:number|'fit')=>void}){
  return (<span className="document-zoom-buttons">
                  <button
                    type="button"
                    className="button"
                    aria-pressed={zoom === 'fit'}
                    onClick={() => setZoom('fit')}
                  >
                    Vừa khung
                  </button>
                  <button
                    type="button"
                    className="button"
                    aria-label="Thu nhỏ tài liệu"
                    onClick={() =>
                      setZoom(Math.max(0.25, (typeof zoom === 'number' ? zoom : 0.75) - 0.1))
                    }
                  >
                    −
                  </button>
                  <span>{zoom === 'fit' ? 'A4' : `${Math.round(zoom * 100)}%`}</span>
                  <button
                    type="button"
                    className="button"
                    aria-label="Phóng to tài liệu"
                    onClick={() =>
                      setZoom(Math.min(1.5, (typeof zoom === 'number' ? zoom : 0.75) + 0.1))
                    }
                  >
                    +
                  </button>
                </span>);
}
