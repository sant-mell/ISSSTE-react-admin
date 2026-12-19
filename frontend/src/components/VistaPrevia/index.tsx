import "./vistaPrevia.css";

// Aviso permanente sobre todo el sitio: vista previa, no oficial.
// Se monta en index.tsx, fuera del router, para cubrir login y rutas privadas.
export const VistaPrevia = () => (
  <>
    <div className="vp-marca" aria-hidden="true" />
    <div className="vp-barra" role="note">
      <strong>VISTA PREVIA</strong>
      <span>
        En evaluación · Sitio no oficial y no operado por el gobierno ·
        Datos ficticios
      </span>
    </div>
  </>
);
